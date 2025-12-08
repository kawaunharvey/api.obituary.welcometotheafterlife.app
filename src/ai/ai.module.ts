import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { DraftGeneratorService } from "./draft-generator.service";
import { OpenAIService } from "./openai.service";
import { QuestionGeneratorService } from "./question-generator.service";
import { LocationParserService } from "./location-parser.service";
import { CaptionGeneratorService } from "./caption-generator.service";
import { PrismaService } from "../prisma/prisma.service";
import { RedisService, SessionCacheService } from "@/redis";

@Module({
  imports: [ConfigModule],
  providers: [
    OpenAIService,
    DraftGeneratorService,
    QuestionGeneratorService,
    LocationParserService,
    CaptionGeneratorService,
    PrismaService,
    SessionCacheService,
    RedisService,
  ],
  exports: [
    OpenAIService,
    DraftGeneratorService,
    QuestionGeneratorService,
    LocationParserService,
    CaptionGeneratorService,
  ],
})
export class AIModule {}
