import { PrismaService } from "@/prisma/prisma.service";
import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { QuestionGeneratorService } from "../ai/question-generator.service";
import { LocationParserService } from "../ai/location-parser.service";
import { SessionCacheService } from "../redis/session-cache.service";
import type { Prisma } from "@prisma/client";
import { StartSessionWithBasicsDto } from "./questionnaire.dto";

export interface StartQuestionnaireDto {
  userId?: string;
  memorialId?: string;
  partnerId?: string;
  maxQuestions?: number; // Default: 7
  deceasedFullName?: string;
  yearOfBirth?: number;
  yearOfPassing?: number;
  keyLocationsText?: string;
}

export interface AnswerQuestionDto {
  sessionQuestionId: string;
  value: unknown;
  textValue?: string;
}

@Injectable()
export class QuestionnaireService {
  private readonly logger = new Logger(QuestionnaireService.name);

  constructor(
    private prisma: PrismaService,
    private questionGenerator: QuestionGeneratorService,
    private locationParser: LocationParserService,
    private sessionCache: SessionCacheService,
  ) {}

  /**
   * Start a new questionnaire session with name question + dob_dod question + 2 random seed questions
   */
  async startQuestionnaire(dto: StartQuestionnaireDto) {
    this.logger.log(`Starting questionnaire for user ${dto.userId}`);

    const maxQuestions = dto.maxQuestions || 7; // Default to 7 questions

    // Parse locations if provided so we can persist both structured and raw text
    let parsedLocations: {
      place: string;
      context: string;
      description?: string;
    }[] = [];
    if (dto.keyLocationsText) {
      this.logger.log(`Parsing locations text: "${dto.keyLocationsText}"`);
      parsedLocations = await this.locationParser.parseLocationsText(
        dto.keyLocationsText,
        dto.deceasedFullName ?? "",
      );
      this.logger.log(
        `Successfully parsed ${parsedLocations.length} locations`,
      );
    }

    // Create session
    const session = await this.prisma.obituarySession.create({
      data: {
        userId: dto.userId,
        memorialId: dto.memorialId,
        partnerId: dto.partnerId,
        status: "in_progress",
        questionnaire: {
          maxQuestions,
          originalLocationsText: dto.keyLocationsText,
        }, // Store maxQuestions and raw locations in questionnaire JSON
        deceasedFullName: dto.deceasedFullName,
        yearOfBirth: dto.yearOfBirth,
        yearOfPassing: dto.yearOfPassing,
        keyLocationsText: dto.keyLocationsText,
        keyLocations: parsedLocations,
        totalQuestions: 0,
        answeredCount: 0,
        completionRate: 0,
      },
    });

    // Get the name question (type: "name")
    const nameQuestion = await this.prisma.question.findFirst({
      where: {
        source: "seed",
        isActive: true,
        type: "name",
      },
      orderBy: {
        priority: "desc",
      },
    });

    if (!nameQuestion) {
      throw new Error("Name question not found. Please run seed script first.");
    }

    // Get the date of birth/death question (type: "dob_dod")
    const dobDodQuestion = await this.prisma.question.findFirst({
      where: {
        source: "seed",
        isActive: true,
        type: "dob_dod",
      },
      orderBy: {
        priority: "desc",
      },
    });

    if (!dobDodQuestion) {
      throw new Error(
        "Date of birth/death question not found. Please run seed script first.",
      );
    }

    // Get other seed questions (excluding the name and dob_dod questions)
    const otherSeedQuestions = await this.prisma.question.findMany({
      where: {
        source: "seed",
        isActive: true,
        id: { notIn: [nameQuestion.id, dobDodQuestion.id] },
      },
    });

    if (otherSeedQuestions.length < 2) {
      throw new Error(
        "Not enough seed questions found. Please run seed script first.",
      );
    }

    // Randomly select 2 questions from the seed questions for positions 3 and 4
    const shuffled = otherSeedQuestions.sort(() => 0.5 - Math.random());
    const randomQuestions = shuffled.slice(0, 2);

    // Create session questions: name first, dob_dod second, then 2 random
    const questionsToAdd = [nameQuestion, dobDodQuestion, ...randomQuestions];
    const sessionQuestions = await Promise.all(
      questionsToAdd.map((question, index) =>
        this.prisma.sessionQuestion.create({
          data: {
            sessionId: session.id,
            questionId: question.id,
            sequence: index + 1,
          },
        }),
      ),
    );

    // Update session with total questions (will be 4, then AI will add more)
    await this.prisma.obituarySession.update({
      where: { id: session.id },
      data: {
        totalQuestions: sessionQuestions.length,
      },
    });

    // Get the first question (should be name question)
    const currentQuestion = await this.getCurrentQuestion(session.id);

    return {
      sessionId: session.id,
      totalQuestions: sessionQuestions.length,
      answeredCount: 0,
      completionRate: 0,
      currentQuestion,
    };
  }

  /**
   * Start a new questionnaire session with basic information pre-filled
   * This replaces the need for name, dob_dod, and location questions
   */
  async startSessionWithBasics(dto: StartSessionWithBasicsDto) {
    this.logger.log(`Starting session with basics for user ${dto.userId}`);

    const maxQuestions = dto.maxQuestions || 7;

    // Parse the locations text using AI
    this.logger.log(`Parsing locations text: "${dto.keyLocationsText}"`);
    const parsedLocations = await this.locationParser.parseLocationsText(
      dto.keyLocationsText,
      dto.deceasedFullName,
    );

    this.logger.log(`Successfully parsed ${parsedLocations.length} locations`);

    // Create session with basic information pre-filled
    const session = await this.prisma.obituarySession.create({
      data: {
        userId: dto.userId,
        memorialId: dto.memorialId,
        partnerId: dto.partnerId,
        status: "in_progress",
        questionnaire: {
          maxQuestions,
          originalLocationsText: dto.keyLocationsText,
        },
        deceasedFullName: dto.deceasedFullName,
        yearOfBirth: dto.yearOfBirth,
        yearOfPassing: dto.yearOfPassing,
        keyLocationsText: dto.keyLocationsText,
        keyLocations: parsedLocations,
        totalQuestions: 0,
        answeredCount: 0,
        completionRate: 0,
      },
    });

    // Create DTO with parsed locations for selecting starter question
    const dtoWithParsedLocations = {
      ...dto,
      keyLocations: parsedLocations,
    };

    // Select a starter question from the seed questions based on the information provided
    const starterQuestion = await this.selectStarterQuestion(
      session.id,
      dtoWithParsedLocations,
    );

    if (!starterQuestion) {
      throw new Error(
        "Unable to select starter question. Please check seed data.",
      );
    }

    // Create the starter question
    const sessionQuestion = await this.prisma.sessionQuestion.create({
      data: {
        sessionId: session.id,
        questionId: starterQuestion.id,
        sequence: 1,
      },
    });

    // Update session with total questions (initially 1, AI will add more after first answer)
    await this.prisma.obituarySession.update({
      where: { id: session.id },
      data: {
        totalQuestions: 1,
      },
    });

    // Return the starter question
    const currentQuestion = {
      sessionQuestionId: sessionQuestion.id,
      questionId: starterQuestion.id,
      text: starterQuestion.text,
      type: starterQuestion.type,
      category: starterQuestion.category,
      options: starterQuestion.options,
      expectedLength: starterQuestion.expectedLength,
      context: starterQuestion.context,
      sequence: 1,
    };

    return {
      sessionId: session.id,
      totalQuestions: 1,
      answeredCount: 0,
      completionRate: 0,
      currentQuestion,
      preFilledInfo: {
        deceasedFullName: dto.deceasedFullName,
        yearOfBirth: dto.yearOfBirth,
        yearOfPassing: dto.yearOfPassing,
        keyLocations: parsedLocations,
        originalLocationsText: dto.keyLocationsText,
      },
    };
  }

  /**
   * Get the current unanswered question for a session
   */
  async getCurrentQuestion(sessionId: string) {
    // Try cache first
    const cachedQuestion =
      await this.sessionCache.getCurrentQuestion(sessionId);
    if (cachedQuestion) {
      this.logger.debug(
        `Cache hit for current question in session ${sessionId}`,
      );
      return {
        sessionQuestionId: cachedQuestion.id,
        questionId: cachedQuestion.id,
        text: cachedQuestion.text,
        type: cachedQuestion.type,
        category: cachedQuestion.category,
        sequence: cachedQuestion.sequence,
        required: cachedQuestion.required,
      };
    }

    this.logger.debug(
      `Cache miss for current question in session ${sessionId}, querying database`,
    );

    // Debug: log all session questions
    const allQuestions = await this.prisma.sessionQuestion.findMany({
      where: { sessionId },
      orderBy: { sequence: "asc" },
      select: {
        id: true,
        sequence: true,
        wasAnswered: true,
        skippedAt: true,
      },
    });
    this.logger.debug(`All session questions: ${JSON.stringify(allQuestions)}`);

    // Fetch and filter in-memory to avoid any unexpected query issues
    const pendingQuestions = await this.prisma.sessionQuestion.findMany({
      where: {
        sessionId,
      },
      orderBy: {
        sequence: "asc",
      },
      include: {
        question: true,
      },
    });

    const sessionQuestion = pendingQuestions.find(
      (q) => q.wasAnswered === false && q.skippedAt === null,
    );

    if (!sessionQuestion) {
      this.logger.debug(
        `No unanswered questions found after in-memory filtering. Query: wasAnswered=false, skippedAt=null`,
      );
      return null;
    }

    const question = {
      sessionQuestionId: sessionQuestion.id,
      questionId: sessionQuestion.question.id,
      text: sessionQuestion.question.text,
      type: sessionQuestion.question.type,
      category: sessionQuestion.question.category,
      options: sessionQuestion.question.options,
      expectedLength: sessionQuestion.question.expectedLength,
      context: sessionQuestion.question.context,
      sequence: sessionQuestion.sequence,
    };

    // Cache the current question
    const currentQuestionCache = {
      id: sessionQuestion.id,
      text: sessionQuestion.question.text,
      type: String(sessionQuestion.question.type),
      category: String(sessionQuestion.question.category),
      sequence: sessionQuestion.sequence,
      required: true, // Default to required
    };

    await this.sessionCache.setCurrentQuestion(sessionId, currentQuestionCache);

    return question;
  }

  /**
   * Submit an answer to a question
   */
  async answerQuestion(sessionId: string, dto: AnswerQuestionDto) {
    this.logger.log(
      `Answering question ${dto.sessionQuestionId} for session ${sessionId}`,
    );

    // Verify session question exists and belongs to session
    const sessionQuestion = await this.prisma.sessionQuestion.findFirst({
      where: {
        id: dto.sessionQuestionId,
        sessionId,
      },
      include: {
        question: true,
      },
    });

    if (!sessionQuestion) {
      throw new NotFoundException("Question not found in this session");
    }

    // Calculate word count if text value provided
    const wordCount = dto.textValue ? dto.textValue.split(/\s+/).length : 0;

    // Get userId for the answer
    const userSession = await this.prisma.obituarySession.findUnique({
      where: { id: sessionId },
      select: { userId: true },
    });

    // Upsert answer (create or update if already exists)
    const answer = await this.prisma.answer.upsert({
      where: {
        sessionQuestionId: dto.sessionQuestionId,
      },
      create: {
        sessionQuestionId: dto.sessionQuestionId,
        questionId: sessionQuestion.questionId,
        userId: userSession?.userId,
        value: dto.value as Prisma.InputJsonValue,
        textValue: dto.textValue,
        wordCount,
        status: "complete",
      },
      update: {
        value: dto.value as Prisma.InputJsonValue,
        textValue: dto.textValue,
        wordCount,
        status: "complete",
        answeredAt: new Date(), // Update timestamp when answer is modified
      },
    });

    // Mark session question as answered
    await this.prisma.sessionQuestion.update({
      where: { id: dto.sessionQuestionId },
      data: {
        wasAnswered: true,
      },
    });

    // Update session stats
    const answeredCount = await this.prisma.sessionQuestion.count({
      where: {
        sessionId,
        wasAnswered: true,
      },
    });

    let totalQuestions = await this.prisma.sessionQuestion.count({
      where: { sessionId },
    });

    // Get session info to check maxQuestions and basic info
    const session = await this.prisma.obituarySession.findUnique({
      where: { id: sessionId },
    });

    const maxQuestions =
      (session?.questionnaire as { maxQuestions?: number })?.maxQuestions || 7;

    // Check if session was started with basic info (has deceasedFullName)
    const sessionData = session as {
      deceasedFullName?: string;
      dateOfBirth?: Date;
      dateOfPassing?: Date;
      yearOfBirth?: number;
      yearOfPassing?: number;
      keyLocations?: unknown;
    };
    const hasBasicInfo = sessionData?.deceasedFullName; // Different logic for sessions with basic info vs traditional questionnaire
    if (hasBasicInfo) {
      // For sessions with basic info: Generate AI questions after the first answer
      const aiQuestionsCount = maxQuestions - 2; // starter + final question = 2, rest are AI

      if (answeredCount === 1 && totalQuestions === 1) {
        this.logger.log(
          `User answered starter question. Generating ${aiQuestionsCount} AI-based questions...`,
        );
        this.logger.debug(
          `Session data for AI generation: ${JSON.stringify(sessionData)}`,
        );
        try {
          await this.generateAIQuestionsFromBasicInfo(
            sessionId,
            aiQuestionsCount,
            sessionData,
          );

          // Recount total questions after AI generation
          totalQuestions = await this.prisma.sessionQuestion.count({
            where: { sessionId },
          });

          this.logger.log(
            `Successfully generated AI questions. Total questions now: ${totalQuestions}`,
          );

          // Invalidate session cache since new questions were added
          await this.sessionCache.invalidateSessionQuestions(sessionId);
        } catch (error) {
          this.logger.error("Failed to generate AI questions:", error);
          // Continue without failing - user can still progress
        }
      }
    } else {
      // Original logic for traditional questionnaire flow
      const aiQuestionsCount = maxQuestions - 5; // 4 initial + final question = 5, rest are AI

      // If this is the 4th answer and we only have 4 questions, generate AI questions
      if (answeredCount === 4 && totalQuestions === 4) {
        this.logger.log(
          `User answered 4 initial questions. Generating ${aiQuestionsCount} AI-based questions...`,
        );

        try {
          await this.generateAIQuestions(sessionId, aiQuestionsCount);

          // Recount total questions after AI generation
          totalQuestions = await this.prisma.sessionQuestion.count({
            where: { sessionId },
          });

          this.logger.log(
            `Successfully generated AI questions. Total questions now: ${totalQuestions}`,
          );

          // Invalidate session cache since new questions were added
          await this.sessionCache.invalidateSessionQuestions(sessionId);
        } catch (error) {
          this.logger.error("Failed to generate AI questions:", error);
          // Continue without failing - user can still progress
        }
      }
    }

    const completionRate = (answeredCount / totalQuestions) * 100;

    await this.prisma.obituarySession.update({
      where: { id: sessionId },
      data: {
        answeredCount,
        totalQuestions,
        completionRate,
        lastActiveAt: new Date(),
      },
    });

    // Invalidate session state cache since an answer was submitted
    await this.sessionCache.invalidateSessionState(sessionId);

    // Get next question
    const nextQuestion = await this.getCurrentQuestion(sessionId);

    return {
      answerId: answer.id,
      answeredCount,
      totalQuestions,
      completionRate,
      nextQuestion,
      shouldGenerateFollowUp: wordCount >= 20, // Signal to generate follow-ups
    };
  }

  /**
   * Skip a question
   */
  async skipQuestion(sessionId: string, sessionQuestionId: string) {
    const sessionQuestion = await this.prisma.sessionQuestion.findFirst({
      where: {
        id: sessionQuestionId,
        sessionId,
      },
      include: {
        question: true,
      },
    });

    if (!sessionQuestion) {
      throw new NotFoundException("Question not found in this session");
    }

    await this.prisma.sessionQuestion.update({
      where: { id: sessionQuestionId },
      data: {
        skippedAt: new Date(),
      },
    });

    // Get session info
    const session = await this.prisma.obituarySession.findUnique({
      where: { id: sessionId },
    });

    const maxQuestions =
      (session?.questionnaire as { maxQuestions?: number })?.maxQuestions || 7;

    // Count current questions and skipped questions
    const totalQuestions = await this.prisma.sessionQuestion.count({
      where: { sessionId },
    });

    const skippedCount = await this.prisma.sessionQuestion.count({
      where: {
        sessionId,
        skippedAt: { not: null },
      },
    });

    const answeredCount = await this.prisma.sessionQuestion.count({
      where: {
        sessionId,
        wasAnswered: true,
      },
    });

    // Check if we need to generate a replacement question
    // Only if we haven't reached maxQuestions yet and user has answered at least 4 questions
    if (totalQuestions < maxQuestions && answeredCount >= 4) {
      this.logger.log(
        `Question skipped. Generating 1 replacement question to maintain max of ${maxQuestions}`,
      );

      try {
        // Get the most recent answer to base new question on
        const lastAnswer = await this.prisma.answer.findFirst({
          where: {
            sessionQuestion: {
              sessionId,
            },
          },
          orderBy: {
            answeredAt: "desc",
          },
        });

        if (lastAnswer) {
          // Generate a new AI question to replace the skipped one
          const lastAnswer = await this.prisma.answer.findFirst({
            where: {
              sessionQuestion: {
                sessionId,
              },
            },
            orderBy: {
              answeredAt: "desc",
            },
          });

          if (lastAnswer) {
            await this.questionGenerator.generateFollowUpQuestions(
              lastAnswer.id,
              1,
            );
          }
        }
      } catch (error) {
        this.logger.error("Failed to generate replacement question:", error);
        // Continue without failing
      }
    } else if (totalQuestions >= maxQuestions && skippedCount > 0) {
      // If we're at max questions and a question was skipped,
      // No longer adding final question dynamically
    }

    // Update session
    await this.prisma.obituarySession.update({
      where: { id: sessionId },
      data: {
        lastActiveAt: new Date(),
        totalQuestions: await this.prisma.sessionQuestion.count({
          where: { sessionId },
        }),
      },
    });

    const nextQuestion = await this.getCurrentQuestion(sessionId);

    return {
      skipped: true,
      nextQuestion,
    };
  }

  /**
   * Get session progress
   */
  async getSessionProgress(sessionId: string) {
    const session = await this.prisma.obituarySession.findUnique({
      where: { id: sessionId },
      include: {
        sessionQuestions: {
          include: {
            question: true,
            answer: true,
          },
          orderBy: {
            sequence: "asc",
          },
        },
      },
    });

    if (!session) {
      throw new NotFoundException("Session not found");
    }

    const answered = session.sessionQuestions.filter((sq) => sq.wasAnswered);
    const skipped = session.sessionQuestions.filter((sq) => sq.skippedAt);
    const remaining = session.sessionQuestions.filter(
      (sq) => !sq.wasAnswered && !sq.skippedAt,
    );

    return {
      sessionId: session.id,
      status: session.status,
      totalQuestions: session.totalQuestions,
      answeredCount: session.answeredCount,
      skippedCount: skipped.length,
      remainingCount: remaining.length,
      completionRate: session.completionRate,
      startedAt: session.startedAt,
      lastActiveAt: session.lastActiveAt,
      questionnaire: session.questionnaire,
      questions: session.sessionQuestions.map((sq) => ({
        sessionQuestionId: sq.id,
        text: sq.question.text,
        category: sq.question.category,
        type: sq.question.type,
        sequence: sq.sequence,
        wasAnswered: sq.wasAnswered,
        wasSkipped: !!sq.skippedAt,
        answer: sq.answer
          ? {
              id: sq.answer.id,
              textValue: sq.answer.value ?? sq.answer.textValue,
              wordCount: sq.answer.wordCount,
              answeredAt: sq.answer.answeredAt,
            }
          : null,
      })),
    };
  }

  /**
   * Get all answers for a session (for draft generation)
   */
  async getSessionAnswers(sessionId: string) {
    const answers = await this.prisma.answer.findMany({
      where: {
        sessionQuestion: {
          sessionId,
        },
      },
      include: {
        question: true,
        sessionQuestion: true,
      },
      orderBy: {
        answeredAt: "asc",
      },
    });

    return answers.map((answer) => ({
      questionId: answer.questionId,
      questionText: answer.question.text,
      category: answer.question.category,
      type: answer.question.type,
      answer: answer.textValue || answer.value,
      wordCount: answer.wordCount,
      sentiment: answer.sentiment,
      keyPhrases: answer.keyPhrases,
      answeredAt: answer.answeredAt,
    }));
  }

  /**
   * Generate AI-based questions using basic information and starter answer context
   * This is specifically for sessions started with basic info
   */
  private async generateAIQuestionsFromBasicInfo(
    sessionId: string,
    count: number,
    session: {
      deceasedFullName?: string;
      dateOfBirth?: Date;
      dateOfPassing?: Date;
      yearOfBirth?: number;
      yearOfPassing?: number;
      keyLocations?: unknown;
    },
  ): Promise<void> {
    this.logger.log(
      `Generating ${count} AI questions using basic info for session ${sessionId}`,
    );

    this.logger.log(`CHECKPOINT 1: Method started successfully`);

    this.logger.log(`About to log session data...`);
    try {
      this.logger.log(
        `Session data for AI generation: ${JSON.stringify(session)}`,
      );
    } catch (err) {
      this.logger.error(`Error stringifying session data: ${err}`);
      this.logger.log(`Session keys: ${Object.keys(session)}`);
    }

    // Get the starter answer for context
    const starterAnswer = await this.prisma.answer.findFirst({
      where: {
        sessionQuestion: {
          sessionId,
        },
      },
      orderBy: {
        answeredAt: "desc",
      },
      include: {
        question: true,
      },
    });

    if (!starterAnswer) {
      this.logger.warn(
        `No starter answer found for session ${sessionId}, falling back to basic info only`,
      );
    }

    if (
      !session.deceasedFullName ||
      !session.yearOfBirth ||
      !session.yearOfPassing
    ) {
      this.logger.error(`Missing basic information for session ${sessionId}`);
      this.logger.error(
        `Has: deceasedFullName=${!!session.deceasedFullName}, yearOfBirth=${!!session.yearOfBirth}, yearOfPassing=${!!session.yearOfPassing}`,
      );
      throw new Error("Session missing required basic information");
    }

    // Convert years to Date objects for the AI service
    const dateOfBirth = new Date(session.yearOfBirth, 0, 1);
    const dateOfPassing = new Date(session.yearOfPassing, 11, 31);

    // Prepare context including basic info and starter answer
    const basicInfo = {
      deceasedFullName: session.deceasedFullName,
      dateOfBirth: dateOfBirth,
      dateOfPassing: dateOfPassing,
      keyLocations:
        (session.keyLocations as {
          place: string;
          context: string;
          description?: string;
        }[]) || [],
      starterAnswer: starterAnswer
        ? {
            question: starterAnswer.question.text,
            answer: String(starterAnswer.textValue || starterAnswer.value),
          }
        : null,
    };

    // Generate questions using the enhanced context
    await this.questionGenerator.generateQuestionsFromBasicInfo(
      sessionId,
      basicInfo,
      count,
    );
  }

  /**
   * Generate AI-based follow-up questions based on the most recent answer
   * This is called automatically after the 5th question is answered
   */
  private async generateAIQuestions(
    sessionId: string,
    count: number,
  ): Promise<void> {
    // Get the most recent answered question to base AI generation on
    const lastAnswer = await this.prisma.answer.findFirst({
      where: {
        sessionQuestion: {
          sessionId,
        },
      },
      orderBy: {
        answeredAt: "desc",
      },
      include: {
        question: true,
      },
    });

    if (!lastAnswer) {
      this.logger.warn(
        `No answers found for session ${sessionId}, cannot generate AI questions`,
      );
      return;
    }

    // Generate multiple follow-up questions based on the last answer
    this.logger.log(
      `Generating ${count} AI questions based on answer: ${lastAnswer.id}`,
    );

    await this.questionGenerator.generateFollowUpQuestions(
      lastAnswer.id,
      count,
    );
  }

  /**
   * Submit additional context at the end of the session
   * This will be stored in the session and used when generating drafts
   */
  async submitAdditionalContext(
    sessionId: string,
    additionalContext: string,
  ): Promise<void> {
    this.logger.log(`Submitting additional context for session ${sessionId}`);

    const session = await this.prisma.obituarySession.findUnique({
      where: { id: sessionId },
    });

    if (!session) {
      throw new NotFoundException("Session not found");
    }

    // Store additional context in the questionnaire JSON field
    const updatedQuestionnaire = {
      ...(session.questionnaire as object),
      additionalContext,
    };

    await this.prisma.obituarySession.update({
      where: { id: sessionId },
      data: {
        questionnaire: updatedQuestionnaire as any,
        additionalContext,
        lastActiveAt: new Date(),
      },
    });

    // Invalidate session cache
    await this.sessionCache.invalidateSession(sessionId);

    this.logger.log(`Additional context saved for session ${sessionId}`);
  }

  /**
   * Update key locations for an existing session using raw text
   */
  async updateKeyLocations(sessionId: string, keyLocationsText: string) {
    this.logger.log(`Updating key locations for session ${sessionId}`);

    const session = await this.prisma.obituarySession.findUnique({
      where: { id: sessionId },
    });

    if (!session) {
      throw new NotFoundException("Session not found");
    }

    const parsedLocations = await this.locationParser.parseLocationsText(
      keyLocationsText,
      (session.questionnaire as any)?.deceasedFullName ??
        session.deceasedFullName ??
        "",
    );

    const updatedQuestionnaire = {
      ...(session.questionnaire as object),
      originalLocationsText: keyLocationsText,
    };

    await this.prisma.obituarySession.update({
      where: { id: sessionId },
      data: {
        keyLocationsText,
        keyLocations: parsedLocations,
        questionnaire: updatedQuestionnaire as any,
        lastActiveAt: new Date(),
      },
    });

    await this.sessionCache.invalidateSession(sessionId);

    this.logger.log(
      `Key locations updated for session ${sessionId} (${parsedLocations.length} parsed)`,
    );

    return {
      sessionId,
      locationsCount: parsedLocations.length,
    };
  }

  /**
   * Select an appropriate starter question from the seed questions based on the provided information
   */
  private async selectStarterQuestion(
    sessionId: string,
    basicInfo: {
      keyLocations: { place: string; context: string; description?: string }[];
    },
  ) {
    this.logger.log(`Selecting starter question for session ${sessionId}`);

    // Priority order for starter question selection based on locations and other info
    const locationTypes = basicInfo.keyLocations.map((loc) =>
      loc.context.toLowerCase(),
    );

    // If they have multiple significant places, ask about relationships in those places
    if (basicInfo.keyLocations.length > 2) {
      const starterQuestion = await this.prisma.question.findFirst({
        where: {
          source: "seed",
          isActive: true,
          OR: [
            { text: { contains: "important people", mode: "insensitive" } },
            { text: { contains: "family", mode: "insensitive" } },
            { category: "relationships" },
          ],
        },
        orderBy: { priority: "desc" },
      });

      if (starterQuestion) return starterQuestion;
    }

    // If they lived somewhere interesting, ask about their life there
    if (
      locationTypes.some((type) =>
        ["lived", "grew up", "worked"].includes(type),
      )
    ) {
      const starterQuestion = await this.prisma.question.findFirst({
        where: {
          source: "seed",
          isActive: true,
          OR: [
            {
              text: {
                contains: "spend most of their life",
                mode: "insensitive",
              },
            },
            { text: { contains: "where", mode: "insensitive" } },
            { category: "biographical" },
          ],
        },
        orderBy: { priority: "desc" },
      });

      if (starterQuestion) return starterQuestion;
    }

    // Default to a general relationship question if no specific match
    const relationshipQuestion = await this.prisma.question.findFirst({
      where: {
        source: "seed",
        isActive: true,
        category: "relationships",
        type: { in: ["text_long", "text_short"] },
      },
      orderBy: { priority: "desc" },
    });

    if (relationshipQuestion) return relationshipQuestion;

    // Ultimate fallback to any active seed question
    return await this.prisma.question.findFirst({
      where: {
        source: "seed",
        isActive: true,
        type: { in: ["text_long", "text_short"] },
      },
      orderBy: { priority: "desc" },
    });
  }
}
