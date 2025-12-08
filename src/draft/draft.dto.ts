import { IsOptional, IsString, IsNotEmpty } from "class-validator";

export class GenerateDraftDto {
  @IsNotEmpty()
  @IsString()
  sessionId: string;

  @IsString()
  tone: string;

  @IsString()
  length: string;
}

export class RegenerateDraftDto {
  @IsNotEmpty()
  @IsString()
  draftId: string;

  @IsOptional()
  @IsString()
  tone?: string;

  @IsOptional()
  @IsString()
  length?: string;

  @IsOptional()
  @IsString()
  customInstructions?: string;
}

export class EstimateCostDto {
  @IsNotEmpty()
  @IsString()
  sessionId: string;

  @IsString()
  length: string;
}
