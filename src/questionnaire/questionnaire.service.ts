import { PrismaService } from "@/prisma/prisma.service";
import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { QuestionGeneratorService } from "../ai/question-generator.service";
import { SessionCacheService } from "../redis/session-cache.service";
import type { Prisma } from "@prisma/client";

export interface StartQuestionnaireDto {
  userId?: string;
  memorialId?: string;
  partnerId?: string;
  maxQuestions?: number; // Default: 7
}

export interface AnswerQuestionDto {
  sessionQuestionId: string;
  value: Prisma.InputJsonValue;
  textValue?: string;
}

@Injectable()
export class QuestionnaireService {
  private readonly logger = new Logger(QuestionnaireService.name);

  constructor(
    private prisma: PrismaService,
    private questionGenerator: QuestionGeneratorService,
    private sessionCache: SessionCacheService,
  ) {}

  /**
   * Start a new questionnaire session with name question + dob_dod question + 2 random seed questions
   */
  async startQuestionnaire(dto: StartQuestionnaireDto) {
    this.logger.log(`Starting questionnaire for user ${dto.userId}`);

    const maxQuestions = dto.maxQuestions || 7; // Default to 7 questions

    // Create session
    const session = await this.prisma.obituarySession.create({
      data: {
        userId: dto.userId,
        memorialId: dto.memorialId,
        partnerId: dto.partnerId,
        status: "in_progress",
        questionnaire: { maxQuestions }, // Store maxQuestions in questionnaire JSON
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

    const sessionQuestion = await this.prisma.sessionQuestion.findFirst({
      where: {
        sessionId,
        wasAnswered: false,
        skippedAt: null,
      },
      orderBy: {
        sequence: "asc",
      },
      include: {
        question: true,
      },
    });

    if (!sessionQuestion) {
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
        value: dto.value,
        textValue: dto.textValue,
        wordCount,
        status: "complete",
      },
      update: {
        value: dto.value,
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

    // Get session info to check maxQuestions
    const session = await this.prisma.obituarySession.findUnique({
      where: { id: sessionId },
    });

    const maxQuestions =
      (session?.questionnaire as { maxQuestions?: number })?.maxQuestions || 7;
    const aiQuestionsCount = maxQuestions - 5; // 4 initial + final question = 5, rest are AI

    // If this is the 4th answer and we only have 4 questions, generate AI questions
    if (answeredCount === 4 && totalQuestions === 4) {
      this.logger.log(
        `User answered 4 initial questions. Generating ${aiQuestionsCount} AI-based questions...`,
      );

      try {
        await this.generateAIQuestions(sessionId, aiQuestionsCount);

        // Add the final "anything else" question
        await this.addFinalQuestion(sessionId);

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
          // Check if the skipped question was the final question
          const isFinalQuestion =
            sessionQuestion.question.text.includes("anything else");

          if (isFinalQuestion) {
            // If final question was skipped, add it back at the end
            this.logger.log(
              "Final question was skipped, adding it back at the end",
            );
            await this.addFinalQuestion(sessionId);
          } else {
            // Generate a new AI question to replace the skipped one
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
      // check if we need to ensure the final question is present
      const finalQuestionExists = await this.prisma.sessionQuestion.findFirst({
        where: {
          sessionId,
          question: {
            text: { contains: "anything else", mode: "insensitive" },
          },
        },
      });

      if (!finalQuestionExists && answeredCount >= 4) {
        this.logger.log(
          "Ensuring final question is present after skip at max questions",
        );
        try {
          await this.addFinalQuestion(sessionId);
        } catch (error) {
          this.logger.error("Failed to add final question:", error);
        }
      }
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
              textValue: sq.answer.textValue,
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
   * Add the final "anything else" question with the person's name
   * This is called after AI questions are generated
   */
  private async addFinalQuestion(sessionId: string): Promise<void> {
    // Check if final question already exists in this session
    const existingFinalQuestion = await this.prisma.sessionQuestion.findFirst({
      where: {
        sessionId,
        question: {
          text: { contains: "anything else", mode: "insensitive" },
        },
      },
    });

    if (existingFinalQuestion) {
      this.logger.log(
        `Final question already exists for session ${sessionId}, skipping`,
      );
      return;
    }

    // Get the person's name from the first answer (name question - sequence 1)
    const nameAnswer = await this.prisma.answer.findFirst({
      where: {
        sessionQuestion: {
          sessionId,
          sequence: 1, // First question is always the name
        },
      },
    });

    // Extract name from the answer value (could be in textValue or value)
    let personName = "them"; // Default fallback

    if (nameAnswer?.textValue) {
      personName = nameAnswer.textValue;
    } else if (nameAnswer?.value && typeof nameAnswer.value === "string") {
      personName = nameAnswer.value;
    } else if (nameAnswer?.value && typeof nameAnswer.value === "object") {
      // If the name question uses a structured format, extract the name
      const nameObj = nameAnswer.value as Record<string, unknown>;
      personName =
        (nameObj.fullName as string) ||
        (nameObj.name as string) ||
        (nameObj.firstName as string) ||
        "them";
    }

    // Create the final question dynamically with the person's name
    const finalQuestion = await this.prisma.question.create({
      data: {
        text: `Is there anything else you'd like to share about ${personName}?`,
        category: "stories",
        type: "text_long",
        source: "ai_generated", // Mark as AI generated since it's dynamic
        priority: 1, // Lowest priority - always last
        isActive: true,
        expectedLength: 200,
      },
    });

    // Get the next sequence number
    const lastSessionQuestion = await this.prisma.sessionQuestion.findFirst({
      where: { sessionId },
      orderBy: { sequence: "desc" },
    });

    const nextSequence = (lastSessionQuestion?.sequence || 0) + 1;

    // Add it as the last question in the session
    await this.prisma.sessionQuestion.create({
      data: {
        sessionId,
        questionId: finalQuestion.id,
        sequence: nextSequence,
      },
    });

    this.logger.log(
      `Added final question for session ${sessionId} with name: ${personName}`,
    );
  }
}
