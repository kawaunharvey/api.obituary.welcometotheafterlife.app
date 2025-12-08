import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { QuestionGeneratorService } from "../ai/question-generator.service";
import { SvcJwtGuard, Scopes } from "../auth";
import {
  AnswerQuestionDto,
  GenerateFollowUpDto,
  SkipQuestionDto,
  StartQuestionnaireDto,
  StartSessionWithBasicsDto,
  SubmitAdditionalContextDto,
  UpdateKeyLocationsDto,
} from "./questionnaire.dto";
import { QuestionnaireService } from "./questionnaire.service";

@ApiTags("Questionnaire")
@Controller("questionnaire")
@UseGuards(SvcJwtGuard)
@ApiBearerAuth()
export class QuestionnaireController {
  constructor(
    private readonly questionnaireService: QuestionnaireService,
    private readonly questionGenerator: QuestionGeneratorService,
  ) {}

  /**
   * POST /questionnaire/start
   * Start a new questionnaire session with seed questions
   */
  @Post("start")
  @HttpCode(HttpStatus.CREATED)
  @Scopes("questionnaire:write")
  @ApiOperation({
    summary: "Start questionnaire",
    description:
      "Start a new questionnaire session with initial seed questions",
  })
  @ApiResponse({
    status: 201,
    description: "Questionnaire session started successfully",
  })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  async startQuestionnaire(@Body() dto: StartQuestionnaireDto) {
    // Use client ID as fallback user identifier for server-to-server calls
    const userId = dto.userId;
    return await this.questionnaireService.startQuestionnaire({
      ...dto,
      userId,
    });
  }

  /**
   * POST /questionnaire/start-with-basics
   * Start a new questionnaire session with basic information pre-filled
   */
  @Post("start-with-basics")
  @HttpCode(HttpStatus.CREATED)
  @Scopes("questionnaire:write")
  @ApiOperation({
    summary: "Start questionnaire with basic info",
    description:
      "Start a new questionnaire session with deceased person's basic information pre-filled",
  })
  @ApiResponse({
    status: 201,
    description: "Questionnaire session started successfully with basic info",
  })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  async startSessionWithBasics(@Body() dto: StartSessionWithBasicsDto) {
    const userId = dto.userId;
    if (!userId) {
      throw new UnauthorizedException(
        "User ID is required to start session with basics",
      );
    }
    return await this.questionnaireService.startSessionWithBasics({
      ...dto,
      userId: dto.userId,
    });
  }

  /**
   * GET /questionnaire/:sessionId
   * Get the current state and progress of a questionnaire session
   */
  @Get(":sessionId")
  @Scopes("questionnaire:read")
  @ApiOperation({
    summary: "Get session progress",
    description:
      "Get the current state and progress of a questionnaire session",
  })
  @ApiResponse({
    status: 200,
    description: "Session progress retrieved successfully",
  })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  @ApiResponse({ status: 404, description: "Session not found" })
  async getSessionProgress(@Param("sessionId") sessionId: string) {
    return await this.questionnaireService.getSessionProgress(sessionId);
  }

  /**
   * GET /questionnaire/:sessionId/current
   * Get the current unanswered question
   */
  @Get(":sessionId/current")
  @Scopes("questionnaire:read")
  @ApiOperation({
    summary: "Get current question",
    description: "Get the current unanswered question for the session",
  })
  @ApiResponse({
    status: 200,
    description: "Current question retrieved successfully",
  })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  @ApiResponse({ status: 404, description: "Session not found" })
  async getCurrentQuestion(@Param("sessionId") sessionId: string) {
    const question =
      await this.questionnaireService.getCurrentQuestion(sessionId);
    return question || { message: "All questions answered!" };
  }

  /**
   * POST /obituary/questionnaire/:sessionId/answer
   * Submit an answer to a question
   */
  @Post(":sessionId/answer")
  @HttpCode(HttpStatus.OK)
  async answerQuestion(
    @Param("sessionId") sessionId: string,
    @Body() dto: AnswerQuestionDto,
  ) {
    const result = await this.questionnaireService.answerQuestion(
      sessionId,
      dto,
    );

    // If the answer is substantial, generate follow-up questions
    if (result.shouldGenerateFollowUp && dto.textValue) {
      try {
        await this.questionGenerator.generateFollowUpQuestions(
          result.answerId,
          2, // Generate 2 follow-up questions
        );
      } catch (error) {
        // Log but don't fail the request if AI generation fails
        console.error("Failed to generate follow-up questions:", error);
      }
    }

    return result;
  }

  /**
   * POST /obituary/questionnaire/:sessionId/skip
   * Skip a question
   */
  @Post(":sessionId/skip")
  @HttpCode(HttpStatus.OK)
  async skipQuestion(
    @Param("sessionId") sessionId: string,
    @Body() dto: SkipQuestionDto,
  ) {
    return await this.questionnaireService.skipQuestion(
      sessionId,
      dto.sessionQuestionId,
    );
  }

  /**
   * POST /obituary/questionnaire/:sessionId/generate-followup
   * Manually trigger AI follow-up question generation for a specific answer
   */
  @Post(":sessionId/generate-followup")
  @HttpCode(HttpStatus.OK)
  async generateFollowUp(
    @Param("sessionId") sessionId: string,
    @Body() dto: GenerateFollowUpDto,
  ) {
    const questionIds = await this.questionGenerator.generateFollowUpQuestions(
      dto.answerId,
      dto.maxQuestions || 3,
    );

    return {
      message: `Generated ${questionIds.length} follow-up questions`,
      questionIds,
    };
  }

  /**
   * GET /obituary/questionnaire/:sessionId/answers
   * Get all answers for the session (for draft generation)
   */
  @Get(":sessionId/answers")
  async getSessionAnswers(@Param("sessionId") sessionId: string) {
    return await this.questionnaireService.getSessionAnswers(sessionId);
  }

  /**
   * POST /questionnaire/:sessionId/additional-context
   * Submit additional context at the end of the session
   * This is an end-session call that stores anything else the user wants to share
   */
  @Post(":sessionId/additional-context")
  @HttpCode(HttpStatus.OK)
  @Scopes("questionnaire:write")
  @ApiOperation({
    summary: "Submit additional context",
    description:
      "Submit additional context at the end of the questionnaire session. This is used to capture any final information the user wants to include.",
  })
  @ApiResponse({
    status: 200,
    description: "Additional context saved successfully",
  })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  @ApiResponse({ status: 404, description: "Session not found" })
  async submitAdditionalContext(
    @Param("sessionId") sessionId: string,
    @Body() dto: SubmitAdditionalContextDto,
  ) {
    await this.questionnaireService.submitAdditionalContext(
      sessionId,
      dto.additionalContext,
    );

    return {
      message: "Additional context saved successfully",
      sessionId,
    };
  }

  /**
   * POST /questionnaire/:sessionId/key-locations
   * Update key locations text for an existing session
   */
  @Post(":sessionId/key-locations")
  @HttpCode(HttpStatus.OK)
  @Scopes("questionnaire:write")
  @ApiOperation({
    summary: "Update key locations",
    description:
      "Update key locations text for an existing questionnaire session. Parses and stores structured locations plus raw text.",
  })
  @ApiResponse({ status: 200, description: "Key locations updated" })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  @ApiResponse({ status: 404, description: "Session not found" })
  async updateKeyLocations(
    @Param("sessionId") sessionId: string,
    @Body() dto: UpdateKeyLocationsDto,
  ) {
    const result = await this.questionnaireService.updateKeyLocations(
      sessionId,
      dto.keyLocationsText,
    );

    return {
      message: "Key locations updated",
      ...result,
    };
  }
}
