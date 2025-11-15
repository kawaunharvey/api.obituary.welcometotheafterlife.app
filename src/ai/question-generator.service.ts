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

IMPORTANT - DO NOT generate:
- Meta questions (e.g., "Are you sure?", "Do you want to continue?", "Would you like to skip?")
- System/UI questions (e.g., "Is this answer correct?", "Do you need help?")
- Confirmation questions (e.g., "Should we move on?", "Are you ready?")
- Questions about the questionnaire process itself
- Questions that don't directly relate to the deceased person's life, story, or legacy

ONLY generate questions that:
- Ask about the person's life, memories, personality, or relationships
- Explore specific stories, events, or characteristics
- Help paint a fuller picture of who they were
- Would appear naturally in an obituary or memorial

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
}
