import { Length, Tone } from "@prisma/client";
import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { OpenAIService } from "./openai.service";
import { PrismaService } from "@/prisma";
import {
  SessionCacheService,
  SessionCacheEntry,
} from "../redis/session-cache.service";

export interface GenerateDraftDto {
  sessionId: string;
  tone: string;
  length: string;
}

export interface RegenerateDraftDto {
  draftId: string;
  tone?: string;
  length?: string;
  customInstructions?: string;
}

const toneMap: Record<string, Tone> = {
  RESPECTFUL: "Traditional",
  TRADITIONAL: "Traditional",
  WARM: "Simple",
  MODERN: "Simple",
  CELEBRATORY: "Celebratory",
  FAITHFORWARD: "FaithForward",
  FAITH_FORWARD: "FaithForward",
  SIMPLE: "Simple",
};

const lengthMap: Record<string, Length> = {
  SHORT: "Short",
  STANDARD: "Standard",
  MEDIUM: "Standard",
  LONG: "Full",
  FULL: "Full",
};

const normalizeTone = (value?: string | Tone): Tone => {
  if (!value) return "Traditional";
  const key = value.toString().toUpperCase();
  return toneMap[key] ?? "Traditional";
};

const normalizeLength = (value?: string | Length): Length => {
  if (!value) return "Standard";
  const key = value.toString().toUpperCase();
  return lengthMap[key] ?? "Standard";
};

@Injectable()
export class DraftGeneratorService {
  private readonly logger = new Logger(DraftGeneratorService.name);

  constructor(
    private openai: OpenAIService,
    private prisma: PrismaService,
    private sessionCache: SessionCacheService,
  ) {}

  private sanitizePlaceholders(content: string, fullName?: string) {
    if (!content) return content;
    const safeFullName = fullName?.trim();
    const firstName = safeFullName?.split(/\s+/)[0];
    const lastName = safeFullName?.split(/\s+/).slice(-1)[0];

    let cleaned = content;
    if (lastName) {
      cleaned = cleaned.replace(/\[last\s*name\]/gi, lastName);
    }
    if (firstName || safeFullName) {
      cleaned = cleaned.replace(
        /\[first\s*name\]/gi,
        firstName || safeFullName!,
      );
    }
    if (safeFullName) {
      // Fallback: replace any other [something name] tokens with the full name
      cleaned = cleaned.replace(/\[[^\]]*name[^\]]*\]/gi, safeFullName);
    }
    // Remove any remaining bracketed placeholders
    cleaned = cleaned.replace(/\[[^\]]+\]/g, safeFullName || "").trim();

    // If a full name is provided but not present, replace the first capitalized name-like phrase or prepend
    if (safeFullName) {
      const hasFullName = new RegExp(
        `\\b${safeFullName.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}\\b`,
        "i",
      ).test(cleaned);

      if (!hasFullName) {
        const replaced = cleaned.replace(
          /\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/, // naive name pattern
          safeFullName,
        );

        cleaned =
          replaced === cleaned ? `${safeFullName} ${cleaned}` : replaced;
      }
    }
    return cleaned;
  }

  /**
   * Generate an obituary draft from session answers
   */
  async generateDraft(dto: GenerateDraftDto): Promise<string> {
    const tone = normalizeTone(dto.tone);
    const length = normalizeLength(dto.length);
    this.logger.log(
      `Generating draft for session ${dto.sessionId} with tone: ${tone}, length: ${length}`,
    );

    // Get session with caching
    const session = await this.getSessionWithCaching(dto.sessionId);

    if (!session) {
      throw new NotFoundException("Session not found");
    }

    // Get answered questions
    const answeredQuestions = session.sessionQuestions
      .filter((sq) => sq.answer)
      .map((sq) => ({
        question: sq.question.text,
        answer: sq.answer!.textValue || JSON.stringify(sq.answer!.value),
        category: sq.question.category,
        type: sq.question.type,
      }));

    if (answeredQuestions.length === 0) {
      throw new Error("No answers found for this session");
    }

    // Extract additional context from session
    const additionalContext = (
      session.questionnaire as { additionalContext?: string }
    )?.additionalContext;

    // Build prompts
    const fullName =
      (session as { deceasedFullName?: string }).deceasedFullName ??
      (
        session.questionnaire as {
          deceasedFullName?: string;
          fullName?: string;
        }
      )?.deceasedFullName ??
      (session.questionnaire as { fullName?: string })?.fullName;

    const systemPrompt = this.buildSystemPrompt(
      tone,
      length,
      undefined,
      fullName,
    );
    const userPrompt = this.buildUserPrompt(answeredQuestions);

    // Generate draft using OpenAI
    const response = await this.openai.createChatCompletion([
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ]);

    const content = response.choices[0].message.content!;
    const wordCount = content.split(/\s+/).length;

    const cleanedContent = this.sanitizePlaceholders(content, fullName);

    // Get next version number
    const version = await this.getNextVersion(dto.sessionId);

    // Determine if paid based on length
    const isPaid = length !== "Short";
    // Save draft with additional context
    const draft = await this.prisma.obituaryDraft.create({
      data: {
        sessionId: dto.sessionId,
        userId: session?.userId || null,
        version,
        tone,
        length,
        content: cleanedContent,
        wordCount,
        additionalContext: additionalContext || null,
        isPaid,
        isPreview: true,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    // Log prompt for cost tracking
    await this.prisma.promptLog.create({
      data: {
        sessionId: dto.sessionId,
        draftId: draft.id,
        model: "gpt-4o-mini",
        systemPrompt,
        userPrompt,
        promptTokens: response.usage?.prompt_tokens || 0,
        completionTokens: response.usage?.completion_tokens || 0,
        costMicros: this.openai.calculateCost(
          response.usage?.prompt_tokens || 0,
          response.usage?.completion_tokens || 0,
        ),
      },
    });

    // Update session status
    await this.prisma.obituarySession.update({
      where: { id: dto.sessionId },
      data: {
        status: "generated",
        targetTone: tone,
        targetLength: length,
        previewText: cleanedContent.substring(0, 200),
        previewWordCount: wordCount,
      },
    });

    // Invalidate session cache since status has changed
    await this.sessionCache.invalidateSession(dto.sessionId);

    this.logger.log(
      `Draft generated: ${draft.id}, ${wordCount} words, version ${version}`,
    );

    return draft.id;
  }

  /**
   * Regenerate a draft with different parameters
   */
  async regenerateDraft(dto: RegenerateDraftDto): Promise<string> {
    this.logger.log(`Regenerating draft based on ${dto.draftId}`);

    const originalDraft = await this.prisma.obituaryDraft.findUnique({
      where: { id: dto.draftId },
      include: {
        session: {
          include: {
            sessionQuestions: {
              include: {
                question: true,
                answer: true,
              },
            },
          },
        },
      },
    });

    if (!originalDraft) {
      throw new NotFoundException("Draft not found");
    }

    // Use new parameters or fall back to original
    const tone = normalizeTone(dto.tone || originalDraft.tone);
    const length = normalizeLength(dto.length || originalDraft.length);

    // Get answered questions
    const answeredQuestions = originalDraft.session.sessionQuestions
      .filter((sq) => sq.answer)
      .map((sq) => ({
        question: sq.question.text,
        answer: sq.answer!.textValue || JSON.stringify(sq.answer!.value),
        category: sq.question.category,
        type: sq.question.type,
      }));

    // Extract additional context from session
    const additionalContext = (
      originalDraft.session.questionnaire as { additionalContext?: string }
    )?.additionalContext;

    // Build prompts with custom instructions if provided
    const fullName =
      originalDraft.session.deceasedFullName ??
      (
        originalDraft.session.questionnaire as
          | { deceasedFullName?: string; fullName?: string }
          | undefined
      )?.deceasedFullName ??
      (
        originalDraft.session.questionnaire as
          | { deceasedFullName?: string; fullName?: string }
          | undefined
      )?.fullName;

    const systemPrompt = this.buildSystemPrompt(
      tone,
      length,
      dto.customInstructions,
      fullName,
    );
    const userPrompt = this.buildUserPrompt(answeredQuestions);

    // Generate new draft
    const response = await this.openai.createChatCompletion([
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ]);

    const content = response.choices[0].message.content!;
    const wordCount = content.split(/\s+/).length;

    // Get next version
    const version = await this.getNextVersion(originalDraft.sessionId);

    // Create new draft with additional context
    const newDraft = await this.prisma.obituaryDraft.create({
      data: {
        sessionId: originalDraft.sessionId,
        userId: originalDraft.userId,
        version,
        tone,
        length,
        content: this.sanitizePlaceholders(content, fullName ?? undefined),
        wordCount,
        additionalContext: additionalContext || null,
        isPaid: length !== "Short",
        isPreview: true,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    // Log prompt
    await this.prisma.promptLog.create({
      data: {
        sessionId: originalDraft.sessionId,
        draftId: newDraft.id,
        model: "gpt-4o-mini",
        systemPrompt,
        userPrompt,
        promptTokens: response.usage?.prompt_tokens || 0,
        completionTokens: response.usage?.completion_tokens || 0,
        costMicros: this.openai.calculateCost(
          response.usage?.prompt_tokens || 0,
          response.usage?.completion_tokens || 0,
        ),
      },
    });

    this.logger.log(
      `New draft generated: ${newDraft.id}, ${wordCount} words, version ${version}`,
    );

    return newDraft.id;
  }

  /**
   * Get a draft by ID with full details
   */
  async getDraft(draftId: string) {
    if (!draftId) {
      throw new NotFoundException("Draft ID is required");
    }
    const draft = await this.prisma.obituaryDraft.findUnique({
      where: { id: draftId },
      include: {
        session: true,
        entitlement: true,
      },
    });

    if (!draft) {
      throw new NotFoundException("Draft not found");
    }

    return {
      id: draft.id,
      sessionId: draft.sessionId,
      version: draft.version,
      tone: draft.tone,
      length: draft.length,
      content: draft.content,
      userId: draft.userId,
      wordCount: draft.wordCount,
      isPaid: draft.isPaid,
      createdAt: draft.createdAt,
      entitlement: draft.entitlement,
      fullName: draft.session.deceasedFullName || "",
      yearOfBirth: draft.session.yearOfBirth,
      yearOfPassing: draft.session.yearOfPassing,
    };
  }

  /**
   * Get all drafts for a session
   */
  async getSessionDrafts(sessionId: string) {
    const drafts = await this.prisma.obituaryDraft.findMany({
      where: { sessionId },
      orderBy: { version: "desc" },
      include: {
        entitlement: true,
      },
    });

    return drafts.map((draft) => ({
      id: draft.id,
      version: draft.version,
      tone: draft.tone,
      length: draft.length,
      wordCount: draft.wordCount,
      isPaid: draft.isPaid,
      createdAt: draft.createdAt,
      preview: `${draft.content.substring(0, 150)}...`,
    }));
  }

  /**
   * Get the latest draft for a session
   */
  async getLatestDraft(sessionId: string) {
    const draft = await this.prisma.obituaryDraft.findFirst({
      where: { sessionId },
      orderBy: { version: "desc" },
      include: {
        entitlement: true,
      },
    });

    if (!draft) {
      throw new NotFoundException("No drafts found for this session");
    }

    return this.getDraft(draft.id);
  }

  /**
   * Build the system prompt based on tone and length
   */
  private buildSystemPrompt(
    tone: Tone,
    length: Length,
    customInstructions?: string,
    fullName?: string,
  ): string {
    const toneDescriptions = {
      Traditional:
        "formal, respectful, and follows classic obituary conventions with dignified language",
      Celebratory:
        "warm, uplifting, and focuses on joyful memories and life celebrations with an optimistic tone",
      FaithForward:
        "incorporates spiritual themes, hope, and faith-based language with reverence",
      Simple:
        "clear, straightforward, and focused on essential facts and memories without embellishment",
    };

    const lengthTargets = {
      Short: "200-250 words",
      Standard: "400-600 words",
      Full: "800-1000 words",
    };

    let prompt = `You are a professional obituary writer specializing in creating meaningful, heartfelt tributes that honor the deceased with authenticity and care.

  NAME USAGE:
  - Use the deceased's full name exactly as provided${fullName ? `: "${fullName}"` : ""}.
  - Do NOT invent, change, or embellish the name. If no name is provided, refer to the person generically (e.g., "they" or "this person") rather than fabricating a name.

TONE: ${toneDescriptions[tone]}
TARGET LENGTH: ${lengthTargets[length]}

STRUCTURE GUIDELINES:
1. Opening: Lead with full name, age (if provided), location, and date of passing
2. Early Life: Birth, family background, upbringing (brief unless specifically detailed)
3. Life Journey: Career, education, achievements, and major life events
4. Character & Personality: Values, traits, what made them special
5. Relationships: Family, friends, community connections
6. Passions & Interests: Hobbies, causes, what brought them joy
7. Legacy: Impact on others, what they'll be remembered for
8. Survivors: List immediate family members who survive them

WRITING GUIDELINES:
- Write in third person past tense
- Use specific details and anecdotes from the provided answers
- Avoid clichés like "passed away peacefully" unless specifically mentioned
- Be authentic - let their unique personality shine through
- Maintain the requested tone throughout
- Stay within the target word count (${lengthTargets[length]})
- Use vivid, specific language rather than generic phrases
- Include direct quotes or memorable sayings if provided
- Balance facts with emotional depth

CRITICAL - HANDLING MISSING INFORMATION:
- NEVER use placeholders like "[insert date]", "[insert name]", "[TBD]", or similar bracketed text
- If specific information is missing (dates, names, locations), simply omit that detail or use graceful language like "recently", "over the years", "in their community"
- If a date of passing is not provided, omit it entirely from the opening rather than using a placeholder
- If ages, specific dates, or other details are unknown, write around them naturally
- Focus on the information that IS provided and craft a complete, polished obituary without gaps or placeholders
- The obituary should read as a finished piece, not a draft with blanks to fill in`;

    // App handles services and donations separately
    prompt += `\n\nDO NOT include memorial service details or donation/charity requests; those are managed in the app.`;

    if (customInstructions) {
      prompt += `\n\nADDITIONAL INSTRUCTIONS:\n${customInstructions}`;
    }

    prompt += `\n\nWrite a complete, publication-ready obituary based on the information provided. Do not include any placeholders, brackets, or notes. Ensure it flows naturally and honors the person's memory with dignity and authenticity. The obituary should be ready to publish as-is without any editing or filling in of missing information.`;

    return prompt;
  }

  /**
   * Build the user prompt with all answers
   */
  private buildUserPrompt(
    answers: Array<{
      question: string;
      answer: string;
      category: string;
      type: string;
    }>,
  ): string {
    // Group answers by category for better organization
    const grouped = answers.reduce(
      (acc, answer) => {
        if (!acc[answer.category]) {
          acc[answer.category] = [];
        }
        acc[answer.category].push(answer);
        return acc;
      },
      {} as Record<string, typeof answers>,
    );

    let prompt = "Here is the information gathered about the deceased:\n\n";

    // Present answers in a structured way
    for (const [category, categoryAnswers] of Object.entries(grouped)) {
      prompt += `## ${category.toUpperCase()}\n`;
      for (const [i, a] of categoryAnswers.entries()) {
        prompt += `${i + 1}. ${a.question}\n- Answer: ${a.answer}\n\n`;
      }
    }

    return prompt;
  }

  /**
   * Get the next version number for a session
   */
  private async getNextVersion(sessionId: string): Promise<number> {
    const lastDraft = await this.prisma.obituaryDraft.findFirst({
      where: { sessionId },
      orderBy: { version: "desc" },
    });

    return (lastDraft?.version || 0) + 1;
  }

  /**
   * Calculate estimated cost for draft generation
   */
  /**
   * Get session with caching support
   */
  private async getSessionWithCaching(
    sessionId: string,
  ): Promise<SessionCacheEntry | null> {
    // Try cache first
    let session = await this.sessionCache.getSession(sessionId);

    if (!session) {
      this.logger.debug(
        `Cache miss for session ${sessionId}, fetching from database`,
      );

      const dbSession = await this.prisma.obituarySession.findUnique({
        where: { id: sessionId },
        include: {
          sessionQuestions: {
            include: {
              question: true,
              answer: true,
            },
            orderBy: { sequence: "asc" },
          },
        },
      });

      if (!dbSession) {
        return null;
      }

      // Transform and cache
      session = this.transformToSessionCache(dbSession);
      await this.sessionCache.setSession(sessionId, session);
    } else {
      this.logger.debug(`Cache hit for session ${sessionId}`);
    }

    return session;
  }

  /**
   * Transform database session to cache format
   */
  private transformToSessionCache(
    dbSession: Record<string, unknown>,
  ): SessionCacheEntry {
    const sessionData = dbSession as Record<string, unknown>;
    const sessionQuestions = (sessionData.sessionQuestions as unknown[]) || [];

    return {
      id: String(sessionData.id || ""),
      userId: sessionData.userId ? String(sessionData.userId) : undefined,
      memorialId: sessionData.memorialId
        ? String(sessionData.memorialId)
        : undefined,
      partnerId: sessionData.partnerId
        ? String(sessionData.partnerId)
        : undefined,
      status: String(sessionData.status || "active"),
      progress: 0, // Default progress
      maxQuestions: 7, // Default max questions
      questionnaire: sessionData.questionnaire,
      createdAt: sessionData.createdAt
        ? new Date(sessionData.createdAt as string).toISOString()
        : new Date().toISOString(),
      updatedAt: sessionData.updatedAt
        ? new Date(sessionData.updatedAt as string).toISOString()
        : new Date().toISOString(),
      sessionQuestions: sessionQuestions.map((sq: unknown) => {
        const sqData = sq as Record<string, unknown>;
        const question = (sqData.question as Record<string, unknown>) || {};
        const answer = sqData.answer
          ? (sqData.answer as Record<string, unknown>)
          : undefined;

        return {
          id: String(sqData.id || ""),
          questionId: String(sqData.questionId || ""),
          sequence: Number(sqData.sequence || 0),
          status: "active", // Default status
          question: {
            id: String(question.id || ""),
            text: String(question.text || ""),
            type: String(question.type || ""),
            category: String(question.category || ""),
          },
          answer: answer
            ? {
                id: String(answer.id || ""),
                value: answer.value,
                textValue: answer.textValue
                  ? String(answer.textValue)
                  : undefined,
              }
            : undefined,
        };
      }),
    };
  }

  async estimateCost(sessionId: string, lengthInput: string): Promise<number> {
    const length = normalizeLength(lengthInput);
    // Try cache first for session data
    let session = await this.sessionCache.getSession(sessionId);

    if (!session) {
      const dbSession = await this.prisma.obituarySession.findUnique({
        where: { id: sessionId },
        include: {
          sessionQuestions: {
            include: {
              answer: true,
            },
          },
        },
      });

      if (!dbSession) {
        throw new NotFoundException("Session not found");
      }

      session = this.transformToSessionCache(dbSession);
      await this.sessionCache.setSession(sessionId, session);
    }

    // Rough estimate based on answer length and target length
    const answerWords = session.sessionQuestions
      .filter((sq) => sq.answer)
      .reduce(
        (sum, sq) =>
          sum +
          String(sq.answer?.textValue || sq.answer?.value || "").split(/\s+/)
            .length,
        0,
      );

    const lengthWordTargets: Record<Length, number> = {
      Short: 225,
      Standard: 500,
      Full: 900,
    };

    // Estimate tokens (rough: 1.3 words per token)
    const estimatedInputTokens = Math.ceil(answerWords * 1.3 + 500); // +500 for system prompt
    const estimatedOutputTokens = Math.ceil(lengthWordTargets[length] * 1.3);

    return this.openai.calculateCost(
      estimatedInputTokens,
      estimatedOutputTokens,
    );
  }
}
