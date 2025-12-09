import { PrismaService } from "@/prisma/prisma.service";
import { QuestionCategory, QuestionType } from "@prisma/client";
import { Injectable, Logger } from "@nestjs/common";
import { z } from "zod";
import { OpenAIService } from "./openai.service";

const FollowUpQuestionSchema = z.object({
  text: z.string(),
  type: z.enum([
    "text_short",
    "text_long",
    "yes_no",
    "multiple_choice",
    "date",
    "relationship",
    "scale",
    "name",
    "dob_dod",
  ]),
  category: z.enum([
    "biographical",
    "personality",
    "achievements",
    "relationships",
    "hobbies",
    "faith",
    "legacy",
    "stories",
    "final_wishes",
  ]),
  context: z.string().optional(),
});

type FollowUpQuestion = z.infer<typeof FollowUpQuestionSchema>;

@Injectable()
export class QuestionGeneratorService {
  private readonly logger = new Logger(QuestionGeneratorService.name);

  constructor(
    private openai: OpenAIService,
    private prisma: PrismaService,
  ) {}

  async generateFollowUpQuestions(
    answerId: string,
    maxQuestions = 3,
  ): Promise<string[]> {
    const answer = await this.prisma.answer.findUnique({
      where: { id: answerId },
      include: {
        question: true,
        sessionQuestion: {
          include: {
            session: true,
          },
        },
      },
    });

    if (!answer || !answer.textValue) {
      this.logger.warn(`Answer ${answerId} not found or has no text value`);
      return [];
    }

    const systemPrompt = `You are an empathetic obituary writer helping someone tell their loved one's story.
Based on the user's answer, generate ${maxQuestions} thoughtful follow-up questions that will help create a more complete and touching obituary.

Rules:
- Questions should be open-ended and encourage storytelling
- Be sensitive and respectful
- Focus on specific details, emotions, and memories
- Avoid yes/no questions unless they lead to deeper exploration
- Keep questions conversational and natural
- Each question should dig deeper into the story being told
- Only use information explicitly provided by the user in this session; ignore any outside knowledge or public facts about the person's name (for example, do NOT assume professions, fame, or sports careers unless the user said so)

IMPORTANT - DO NOT generate:
- Meta questions (e.g., "Are you sure?", "Do you want to continue?", "Would you like to skip?")
- System/UI questions (e.g., "Is this answer correct?", "Do you need help?")
- Confirmation questions (e.g., "Should we move on?", "Are you ready?")
- Questions about the questionnaire process itself
- Questions that don't directly relate to the deceased person's life, story, or legacy
- Questions that rely on celebrity/public figure knowledge that has not been mentioned by the user

ONLY generate questions that:
- Ask about the person's life, memories, personality, or relationships
- Explore specific stories, events, or characteristics
- Help paint a fuller picture of who they were
- Would appear naturally in an obituary or memorial
- Are grounded solely in the details already shared by the user

Return ONLY a JSON object with a "questions" array in this format:
{
  "questions": [
    {
      "text": "question text here",
      "type": "text_long",
      "category": "stories",
      "context": "optional context about why this question matters"
    }
  ]
}`;

    const userPrompt = `Original question: "${answer.question.text}"
User's answer: "${answer.textValue}"

Category: ${answer.question.category}

Generate ${maxQuestions} follow-up questions that will help me write a better obituary.`;

    try {
      const response = await this.openai.createChatCompletion(
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        {
          response_format: { type: "json_object" },
        },
      );

      let content: string | undefined;

      // Handle both stream and non-stream responses
      if ("choices" in response && Array.isArray(response.choices)) {
        content = response.choices[0]?.message?.content as string;
      } else if ("content" in response) {
        // If response is a stream, you may need to accumulate chunks or handle differently
        content = (response as any).content;
      }

      if (!content) {
        this.logger.error("No content in OpenAI response");
        return [];
      }

      const parsed = JSON.parse(content);
      const questions = z
        .array(FollowUpQuestionSchema)
        .parse(parsed.questions || parsed);

      // Filter out meta/system questions
      const validQuestions = questions.filter((q) =>
        this.isValidObituaryQuestion(q.text),
      );

      if (validQuestions.length === 0) {
        this.logger.warn(
          "All generated questions were filtered out as invalid",
        );
        return [];
      }

      // Save generated questions to database
      const createdQuestions: string[] = [];

      for (const q of validQuestions) {
        const created = await this.prisma.question.create({
          data: {
            text: q.text,
            category: q.category as QuestionCategory,
            type: q.type as QuestionType,
            source: "ai_generated",
            context: q.context,
            isActive: true,
            priority: 50, // Medium priority for AI questions
          },
        });

        // Create session question
        const sessionQuestion = await this.prisma.sessionQuestion.create({
          data: {
            sessionId: answer.sessionQuestion.sessionId,
            questionId: created.id,
            sequence: await this.getNextSequence(
              answer.sessionQuestion.sessionId,
            ),
            parentAnswerId: answerId,
            generationPrompt: userPrompt,
          },
        });

        createdQuestions.push(sessionQuestion.id);
      }

      // Update answer with triggered follow-ups
      await this.prisma.answer.update({
        where: { id: answerId },
        data: {
          triggeredFollowUps: createdQuestions,
        },
      });

      this.logger.log(
        `Generated ${createdQuestions.length} follow-up questions for answer ${answerId}`,
      );

      return createdQuestions;
    } catch (error) {
      this.logger.error("Error generating follow-up questions:", error);
      throw error;
    }
  }

  private async getNextSequence(sessionId: string): Promise<number> {
    const lastQuestion = await this.prisma.sessionQuestion.findFirst({
      where: { sessionId },
      orderBy: { sequence: "desc" },
    });

    return (lastQuestion?.sequence || 0) + 1;
  }

  async analyzeAnswerForFollowUp(answerId: string): Promise<boolean> {
    const answer = await this.prisma.answer.findUnique({
      where: { id: answerId },
      include: {
        question: true,
      },
    });

    if (!answer || !answer.textValue) {
      return false;
    }

    // Check if answer is substantial enough (more than 20 words)
    const wordCount = answer.textValue.split(/\s+/).length;
    if (wordCount < 20) {
      return false;
    }

    // Check if we haven't already generated too many follow-ups
    if (answer.triggeredFollowUps && answer.triggeredFollowUps.length >= 3) {
      return false;
    }

    return true;
  }

  /**
   * Validate that a question is appropriate for an obituary questionnaire
   * Filters out meta/system questions
   */
  private isValidObituaryQuestion(questionText: string): boolean {
    const lowerText = questionText.toLowerCase();

    // List of patterns that indicate meta/system questions
    const invalidPatterns = [
      /are you sure/i,
      /do you want to (skip|continue|proceed)/i,
      /would you like to (skip|continue|proceed)/i,
      /is this (answer |)correct/i,
      /do you need help/i,
      /should (we|i) move on/i,
      /are you ready/i,
      /is (this|that) (okay|ok|alright)/i,
      /confirm/i,
      /verify/i,
      /double.?check/i,
      /questionnaire/i,
      /next question/i,
      /previous (question|answer)/i,
      /go back/i,
    ];

    // Check if question matches any invalid patterns
    for (const pattern of invalidPatterns) {
      if (pattern.test(lowerText)) {
        this.logger.warn(
          `Filtered out invalid question: "${questionText}" (matched pattern: ${pattern})`,
        );
        return false;
      }
    }

    // Question must be reasonably long (at least 10 characters)
    if (questionText.trim().length < 10) {
      this.logger.warn(`Filtered out too short question: "${questionText}"`);
      return false;
    }

    // Question should end with a question mark (with some flexibility)
    if (!questionText.trim().endsWith("?")) {
      this.logger.warn(
        `Filtered out non-question: "${questionText}" (no question mark)`,
      );
      return false;
    }

    return true;
  }

  /**
   * Generate questions based on basic information and starter answer
   * Used for sessions that start with pre-filled information
   */
  async generateQuestionsFromBasicInfo(
    sessionId: string,
    basicInfo: {
      deceasedFullName: string;
      dateOfBirth: Date;
      dateOfPassing: Date;
      keyLocations: { place: string; context: string; description?: string }[];
      starterAnswer?: {
        question: string;
        answer: string;
      } | null;
    },
    maxQuestions = 5,
  ): Promise<string[]> {
    this.logger.log(
      `Generating ${maxQuestions} questions from basic info for session ${sessionId}`,
    );

    // Build context from basic information
    const age = Math.floor(
      (basicInfo.dateOfPassing.getTime() - basicInfo.dateOfBirth.getTime()) /
        (365.25 * 24 * 60 * 60 * 1000),
    );
    const locationContexts = basicInfo.keyLocations
      .map((loc) => `${loc.context} in ${loc.place}`)
      .join(", ");

    let contextPrompt = `Based on the following information about ${basicInfo.deceasedFullName}:
- Born: ${basicInfo.dateOfBirth.toDateString()} (lived to age ${age})
- Passed away: ${basicInfo.dateOfPassing.toDateString()}
- Key places: ${locationContexts}`;

    if (basicInfo.starterAnswer) {
      contextPrompt += `
- Starter question answered: "${basicInfo.starterAnswer.question}"
- Their response: "${basicInfo.starterAnswer.answer}"`;
    }

    const userPrompt = `${contextPrompt}

Return ONLY a JSON object with a "questions" array in this format:
{
  "questions": [
    {
      "text": "question text here",
      "type": "text_long",
      "category": "stories",
      "context": "optional context about why this question matters"
    }
  ]
}

Generate ${maxQuestions} thoughtful, specific questions for creating a meaningful obituary. Focus on:
- Personal relationships and family dynamics
- Life achievements and career highlights
- Character traits and values they lived by
- Memorable stories and anecdotes
- Hobbies, interests, and passions
- Community involvement and impact on others
- What made them unique and special

Make questions personal and specific rather than generic. Avoid questions about basic biographical info we already have.
`;
    this.logger.debug("User Prompt for basic info questions:", userPrompt);

    try {
      // ensure system prompt is includes json
      const hasJSON = userPrompt.includes("json");

      if (!hasJSON) {
        this.logger.warn(
          `User prompt does not mention JSON format. This may lead to parsing errors.`,
        );
      }

      const response = await this.openai.createChatCompletion(
        [
          {
            role: "system",
            content:
              "You are an expert obituary writer helping to create thoughtful, personalized questions. Only use details explicitly provided in this session; ignore any outside knowledge about names or public figures. Always respond with valid JSON format as requested.",
          },
          { role: "user", content: userPrompt },
        ],
        {
          response_format: { type: "json_object" },
        },
      );

      const content = response.choices[0]?.message?.content;
      if (!content) {
        throw new Error("No content in OpenAI response");
      }

      this.logger.debug(`OpenAI Response for basic info questions: ${content}`);

      const parsed = JSON.parse(content);
      const questions = parsed.questions || parsed; // Handle both array and object with questions

      if (!Array.isArray(questions)) {
        throw new Error("Response does not contain questions array");
      }

      const validatedQuestions = questions
        .map((q) => FollowUpQuestionSchema.safeParse(q))
        .filter((result) => result.success)
        .map((result) => result.data as FollowUpQuestion)
        .filter((q) => this.isValidObituaryQuestion(q.text))
        .slice(0, maxQuestions);

      this.logger.log(
        `Generated ${validatedQuestions.length} valid questions from basic info`,
      );

      // Create and link questions to session
      const createdQuestions: string[] = [];
      for (let i = 0; i < validatedQuestions.length; i++) {
        const question = validatedQuestions[i];

        // Create the AI-generated question
        const createdQuestion = await this.prisma.question.create({
          data: {
            text: question.text,
            category: question.category as QuestionCategory,
            type: question.type as QuestionType,
            source: "ai_generated",
            context: question.context,
            isActive: true,
            priority: 50 - i, // Decreasing priority for order
          },
        });

        // Get the next sequence number for this session
        const lastSessionQuestion = await this.prisma.sessionQuestion.findFirst(
          {
            where: { sessionId },
            orderBy: { sequence: "desc" },
          },
        );

        const nextSequence = (lastSessionQuestion?.sequence || 0) + 1;

        // Link to session
        await this.prisma.sessionQuestion.create({
          data: {
            sessionId,
            questionId: createdQuestion.id,
            sequence: nextSequence,
          },
        });

        createdQuestions.push(createdQuestion.id);
      }

      this.logger.log(
        `Successfully created ${createdQuestions.length} AI questions from basic info`,
      );

      return createdQuestions;
    } catch (error) {
      this.logger.error(
        `Failed to generate questions from basic info: ${error}`,
      );
      throw new Error(`Question generation failed: ${error}`);
    }
  }
}
