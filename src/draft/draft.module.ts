import { Module } from "@nestjs/common";
import { DraftController } from "./draft.controller";
import { AIModule } from "../ai/ai.module";
import { PrismaService } from "../prisma/prisma.service";
import { RedisModule } from "../redis/redis.module";

@Module({
  imports: [AIModule, RedisModule],
  controllers: [DraftController],
  providers: [PrismaService],
  exports: [],
})
export class DraftModule {}
