import { Type } from "class-transformer";
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsDateString,
} from "class-validator";

export class LocationDto {
  @IsNotEmpty()
  @IsString()
  place: string;

  @IsNotEmpty()
  @IsString()
  context: string; // e.g., "born", "grew up", "lived", "worked"

  @IsOptional()
  @IsString()
  description?: string; // Optional additional details
}

export class StartSessionWithBasicsDto {
  @IsNotEmpty()
  @IsString()
  deceasedFullName: string;

  @IsNotEmpty()
  @IsDateString()
  yearOfBirth: number;

  @IsNotEmpty()
  @IsDateString()
  yearOfPassing: number;
  @IsNotEmpty()
  @IsString()
  keyLocationsText: string; // Natural language text about places that shaped their life

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsString()
  memorialId?: string;

  @IsOptional()
  @IsString()
  partnerId?: string;

  @IsOptional()
  @Type(() => Number)
  maxQuestions?: number = 7;
}

export class StartQuestionnaireDto {
  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsString()
  memorialId?: string;

  @IsOptional()
  @IsString()
  partnerId?: string;

  @IsOptional()
  @Type(() => Number)
  maxQuestions?: number = 7; // Default to 7 questions

  @IsOptional()
  @IsString()
  deceasedFullName?: string;

  @IsOptional()
  @Type(() => Number)
  yearOfBirth?: number;

  @IsOptional()
  @Type(() => Number)
  yearOfPassing?: number;

  @IsOptional()
  @IsString()
  keyLocationsText?: string; // Natural language text about places that shaped their life
}

export class AnswerQuestionDto {
  @IsNotEmpty()
  @IsString()
  sessionQuestionId: string;

  @IsNotEmpty()
  value: unknown;

  @IsOptional()
  @IsString()
  textValue?: string;
}

export class SkipQuestionDto {
  @IsNotEmpty()
  @IsString()
  sessionQuestionId: string;
}

export class GenerateFollowUpDto {
  @IsNotEmpty()
  @IsString()
  answerId: string;

  @IsOptional()
  @Type(() => Number)
  maxQuestions?: number = 3;
}

export class SubmitAdditionalContextDto {
  @IsNotEmpty()
  @IsString()
  additionalContext: string;
}

export class UpdateKeyLocationsDto {
  @IsNotEmpty()
  @IsString()
  keyLocationsText: string;
}
