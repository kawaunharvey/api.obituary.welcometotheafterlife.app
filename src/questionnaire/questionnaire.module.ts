import { Module } from "@nestjs/common";
import { QuestionnaireController } from "./questionnaire.controller";
import { QuestionnaireService } from "./questionnaire.service";
import { AIModule } from "../ai/ai.module";
import { PrismaService } from "../prisma/prisma.service";
import { RedisModule } from "../redis/redis.module";

@Module({
  imports: [AIModule, RedisModule],
  controllers: [QuestionnaireController],
  providers: [QuestionnaireService, PrismaService],
  exports: [QuestionnaireService],
})
export class QuestionnaireModule {}
