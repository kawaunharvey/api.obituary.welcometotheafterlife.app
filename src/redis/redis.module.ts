import { Module } from "@nestjs/common";
import { RedisService } from "./redis.service";
import { SessionCacheService } from "./session-cache.service";

@Module({
  providers: [RedisService, SessionCacheService],
  exports: [RedisService, SessionCacheService],
})
export class RedisModule {}
