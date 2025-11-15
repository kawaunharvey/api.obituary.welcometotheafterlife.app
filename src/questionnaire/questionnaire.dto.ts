import { Type } from "class-transformer";
import { IsNotEmpty, IsOptional, IsString } from "class-validator";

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
}

export class AnswerQuestionDto {
  @IsNotEmpty()
  @IsString()
  sessionQuestionId: string;

  @IsNotEmpty()
  value: any;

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
