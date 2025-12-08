import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { DraftGeneratorService } from "../ai/draft-generator.service";
import { CaptionGeneratorService } from "../ai/caption-generator.service";
import { SvcJwtGuard, Scopes, CurrentUser } from "../auth";
import { ClientCredentialsUser } from "../auth/auth.guard";
import {
  EstimateCostDto,
  GenerateDraftDto,
  RegenerateDraftDto,
} from "./draft.dto";

@ApiTags("Draft")
@Controller("draft")
@UseGuards(SvcJwtGuard)
@ApiBearerAuth()
export class DraftController {
  constructor(
    private readonly draftGenerator: DraftGeneratorService,
    private readonly captionGenerator: CaptionGeneratorService,
  ) {}

  /**
   * POST /draft/generate
   * Generate a new obituary draft from session answers
   */
  @Post("generate")
  @HttpCode(HttpStatus.CREATED)
  @Scopes("draft:write")
  @ApiOperation({
    summary: "Generate obituary draft",
    description:
      "Generate a new obituary draft from questionnaire session answers",
  })
  @ApiResponse({ status: 201, description: "Draft generated successfully" })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  async generateDraft(
    @Body() dto: GenerateDraftDto,
    @CurrentUser() user: ClientCredentialsUser,
  ) {
    const draftId = await this.draftGenerator.generateDraft(dto);
    const draft = await this.draftGenerator.getDraft(draftId);

    return {
      message: "Draft generated successfully",
      draft,
    };
  }

  /**
   * POST /draft/regenerate
   * Regenerate a draft with different tone/length or custom instructions
   */
  @Post("regenerate")
  @HttpCode(HttpStatus.CREATED)
  @Scopes("draft:write")
  @ApiOperation({
    summary: "Regenerate obituary draft",
    description:
      "Regenerate a draft with different tone/length or custom instructions",
  })
  @ApiResponse({ status: 201, description: "Draft regenerated successfully" })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  async regenerateDraft(
    @Body() dto: RegenerateDraftDto,
    @CurrentUser() user: ClientCredentialsUser,
  ) {
    const draftId = await this.draftGenerator.regenerateDraft(dto);
    const draft = await this.draftGenerator.getDraft(draftId);

    return {
      message: "Draft regenerated successfully",
      draft,
    };
  }

  /**
   * GET /draft/:draftId
   * Get a specific draft by ID
   */
  @Get(":draftId")
  @Scopes("draft:read")
  @ApiOperation({
    summary: "Get draft by ID",
    description: "Retrieve a specific draft by its ID",
  })
  @ApiResponse({ status: 200, description: "Draft retrieved successfully" })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  @ApiResponse({ status: 404, description: "Draft not found" })
  async getDraft(@Param("draftId") draftId: string) {
    return await this.draftGenerator.getDraft(draftId);
  }

  /**
   * GET /draft/session/:sessionId
   * Get all drafts for a session
   */
  @Get("session/:sessionId")
  @Scopes("draft:read")
  @ApiOperation({
    summary: "Get session drafts",
    description: "Get all drafts associated with a questionnaire session",
  })
  @ApiResponse({ status: 200, description: "Drafts retrieved successfully" })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  async getSessionDrafts(@Param("sessionId") sessionId: string) {
    const drafts = await this.draftGenerator.getSessionDrafts(sessionId);

    return {
      total: drafts.length,
      drafts,
    };
  }

  /**
   * GET /draft/session/:sessionId/latest
   * Get the latest draft for a session
   */
  @Get("session/:sessionId/latest")
  @Scopes("draft:read")
  @ApiOperation({
    summary: "Get latest draft",
    description: "Get the most recent draft for a questionnaire session",
  })
  @ApiResponse({
    status: 200,
    description: "Latest draft retrieved successfully",
  })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  @ApiResponse({ status: 404, description: "No drafts found for session" })
  async getLatestDraft(@Param("sessionId") sessionId: string) {
    return await this.draftGenerator.getLatestDraft(sessionId);
  }

  /**
   * POST /draft/:draftId/captions
   * Generate short obituary captions for a draft
   */
  @Post(":draftId/captions")
  @HttpCode(HttpStatus.CREATED)
  @Scopes("draft:write")
  @ApiOperation({
    summary: "Generate obituary captions",
    description:
      "Create 3 caption variants (short, medium, long) from an existing obituary draft",
  })
  @ApiResponse({ status: 201, description: "Captions generated successfully" })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  @ApiResponse({ status: 404, description: "Draft not found" })
  async generateCaptions(@Param("draftId") draftId: string) {
    const caption = await this.captionGenerator.generateCaptions(draftId);

    return caption;
  }

  /**
   * GET /draft/:draftId/captions
   * Get generated captions for a draft
   */
  @Get(":draftId/captions")
  @Scopes("draft:read")
  @ApiOperation({
    summary: "Get draft captions",
    description: "Retrieve the stored caption variants for a specific draft",
  })
  @ApiResponse({ status: 200, description: "Captions retrieved successfully" })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  @ApiResponse({ status: 404, description: "Captions not found for draft" })
  async getCaptions(@Param("draftId") draftId: string) {
    const caption = await this.captionGenerator.getCaptions(draftId);

    return caption;
  }

  /**
   * POST /draft/estimate-cost
   * Estimate the cost of generating a draft
   */
  @Post("estimate-cost")
  @HttpCode(HttpStatus.OK)
  @Scopes("draft:read")
  @ApiOperation({
    summary: "Estimate draft cost",
    description: "Estimate the cost of generating a draft for a session",
  })
  @ApiResponse({ status: 200, description: "Cost estimated successfully" })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 403, description: "Insufficient permissions" })
  async estimateCost(@Body() dto: EstimateCostDto) {
    const costMicros = await this.draftGenerator.estimateCost(
      dto.sessionId,
      dto.length,
    );

    return {
      sessionId: dto.sessionId,
      length: dto.length,
      estimatedCostMicros: costMicros,
      estimatedCostUSD: (costMicros / 1_000_000).toFixed(4),
    };
  }
}
