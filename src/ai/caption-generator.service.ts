import { Tone } from "@prisma/client";
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma";
import { OpenAIService } from "./openai.service";

type CaptionVariantSpec = {
  slug: string;
  targetWords: number;
  maxSentences: number;
};

type CaptionPayload = {
  slug?: string;
  text?: string;
  caption?: string;
};

@Injectable()
export class CaptionGeneratorService {
  private readonly logger = new Logger(CaptionGeneratorService.name);

  private readonly variants: CaptionVariantSpec[] = [
    { slug: "short", targetWords: 30, maxSentences: 1 },
    { slug: "medium", targetWords: 60, maxSentences: 2 },
    { slug: "long", targetWords: 80, maxSentences: 3 },
  ];

  constructor(
    private readonly prisma: PrismaService,
    private readonly openai: OpenAIService,
  ) {}

  async generateCaptions(draftId: string) {
    const draft = await this.prisma.obituaryDraft.findUnique({
      where: { id: draftId },
      include: { session: true },
    });

    if (!draft) {
      throw new NotFoundException("Draft not found");
    }

    const fullName = draft.session?.deceasedFullName || undefined;
    const systemPrompt = this.buildSystemPrompt(fullName);
    const userPrompt = this.buildUserPrompt(
      draft.content,
      draft.tone,
      draft.session?.additionalContext ?? undefined,
    );

    const response = await this.openai.createChatCompletion(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      {
        response_format: { type: "json_object" },
      },
    );

    const payload = response.choices?.[0]?.message?.content;
    if (!payload) {
      throw new BadRequestException("No caption content returned from model");
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(payload);
    } catch (error) {
      this.logger.error("Failed to parse caption response", error as Error);
      throw new BadRequestException(
        "Could not parse caption response from model",
      );
    }

    const rawCaptions = this.extractCaptionList(parsed);
    if (!rawCaptions.length) {
      throw new BadRequestException("Model did not return caption variants");
    }

    const captions = this.variants.map((variant, index) => {
      const candidate =
        rawCaptions.find((c) => c.slug === variant.slug) || rawCaptions[index];
      const text = this.extractText(candidate);

      if (!text) {
        throw new BadRequestException(
          `Missing caption text for variant "${variant.slug}"`,
        );
      }

      const normalizedText = this.normalizeCaption(text, variant.maxSentences);

      return {
        slug: variant.slug,
        text: normalizedText,
        tone: draft.tone,
        wordCount: this.countWords(normalizedText),
        sentenceCount: this.countSentences(normalizedText),
      };
    });

    const captionText = JSON.stringify(captions);

    const saved = await this.prisma.obituaryCaption.upsert({
      where: { draftId },
      create: { draftId, captionText },
      update: { captionText },
    });

    await this.prisma.promptLog.create({
      data: {
        sessionId: draft.sessionId,
        draftId: draft.id,
        model: "gpt-4o-mini",
        systemPrompt,
        userPrompt,
        promptTokens: response.usage?.prompt_tokens ?? 0,
        completionTokens: response.usage?.completion_tokens ?? 0,
        costMicros: this.openai.calculateCost(
          response.usage?.prompt_tokens ?? 0,
          response.usage?.completion_tokens ?? 0,
        ),
      },
    });

    this.logger.log(
      `Generated obituary captions for draft ${draft.id} (${captions.length} variants)`,
    );

    return {
      draftId,
      captions,
      createdAt: saved.createdAt,
    };
  }

  async getCaptions(draftId: string) {
    const caption = await this.prisma.obituaryCaption.findUnique({
      where: { draftId },
    });

    if (!caption) {
      this.logger.warn(`No captions stored for draft ${draftId}`);
      throw new NotFoundException("Captions not found for this draft");
    }

    const parsed = this.safeParseCaptions(caption.captionText);

    this.logger.debug(
      `Returning ${parsed.length} captions for draft ${draftId} (created ${caption.createdAt.toISOString()})`,
    );

    return {
      draftId,
      captions: parsed,
      createdAt: caption.createdAt,
    };
  }

  private buildSystemPrompt(fullName?: string) {
    const nameLine = fullName
      ? `Use the exact name provided: "${fullName}".`
      : "If no name is provided, describe the person without inventing a name.";

    return `You are an obituary copywriter creating three concise, emotionally resonant captions for a memorial listing widget.
- Each caption must feel personal, warm, and respectful.
- Avoid placeholders, brackets, hashtags, emojis, or gimmicks.
- Keep everything in third person and past tense.
- Keep tone aligned with the draft.
- Never invent facts or change the person's name.
${nameLine}

Return ONLY a JSON object shaped like:
{
  "captions": [
    { "slug": "short", "text": "..." },
    { "slug": "medium", "text": "..." },
    { "slug": "long", "text": "..." }
  ]
}
`;
  }

  private buildUserPrompt(
    content: string,
    tone: Tone,
    additionalContext?: string,
  ) {
    const trimmed = content.trim();
    const contextSection = additionalContext
      ? `\nAdditional context to honor: ${additionalContext}`
      : "";

    const targets = this.variants
      .map(
        (variant) =>
          `- ${variant.slug}: about ${variant.targetWords} words, maximum ${variant.maxSentences} sentence${variant.maxSentences > 1 ? "s" : ""}`,
      )
      .join("\n");

    return `Create three caption variants for an obituary listing based on the draft below.
Tone: ${tone}
Targets:\n${targets}
${contextSection}

Obituary draft:
"""${trimmed}"""`;
  }

  private extractCaptionList(payload: unknown): CaptionPayload[] {
    if (!payload || typeof payload !== "object") return [];

    const maybeArray = (payload as Record<string, unknown>).captions;
    if (Array.isArray(maybeArray)) {
      return maybeArray as CaptionPayload[];
    }

    if (Array.isArray(payload)) {
      return payload as CaptionPayload[];
    }

    return [];
  }

  private safeParseCaptions(serialized: string | null): CaptionPayload[] {
    if (!serialized) return [];
    try {
      const parsed = JSON.parse(serialized);
      if (Array.isArray(parsed)) return parsed as CaptionPayload[];
      if (Array.isArray((parsed as { captions?: unknown }).captions)) {
        return (parsed as { captions: CaptionPayload[] }).captions;
      }
      return [];
    } catch (error) {
      this.logger.warn("Failed to parse stored captions", error as Error);
      return [];
    }
  }

  private extractText(candidate: CaptionPayload | string | undefined): string {
    if (!candidate) return "";
    if (typeof candidate === "string") return candidate;
    if (typeof candidate.text === "string") return candidate.text;
    if (typeof candidate.caption === "string") return candidate.caption;
    return "";
  }

  private normalizeCaption(text: string, maxSentences: number): string {
    const cleaned = text.replace(/\s+/g, " ").trim();
    if (!cleaned) return cleaned;

    const sentences = cleaned.split(/(?<=[.!?])\s+/);
    if (sentences.length <= maxSentences) {
      return cleaned;
    }

    return sentences.slice(0, maxSentences).join(" ");
  }

  private countWords(text: string): number {
    if (!text.trim()) return 0;
    return text.trim().split(/\s+/).length;
  }

  private countSentences(text: string): number {
    if (!text.trim()) return 0;
    const matches = text.match(/[.!?]+(?=\s|$)/g);
    return matches?.length ?? 1;
  }
}
