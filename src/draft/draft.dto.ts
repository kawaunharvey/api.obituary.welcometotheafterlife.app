import { IsEnum, IsOptional, IsString, IsNotEmpty } from "class-validator";
import { Tone, Length } from "@prisma/client";

export class GenerateDraftDto {
  @IsNotEmpty()
  @IsString()
  sessionId: string;

  @IsEnum(Tone)
  tone: Tone;

  @IsEnum(Length)
  length: Length;
}

export class RegenerateDraftDto {
  @IsNotEmpty()
  @IsString()
  draftId: string;

  @IsOptional()
  @IsEnum(Tone)
  tone?: Tone;

  @IsOptional()
  @IsEnum(Length)
  length?: Length;

  @IsOptional()
  @IsString()
  customInstructions?: string;
}

export class EstimateCostDto {
  @IsNotEmpty()
  @IsString()
  sessionId: string;

  @IsEnum(Length)
  length: Length;
}
