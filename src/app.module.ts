import { CacheModule } from "@nestjs/cache-manager";
import { Module } from "@nestjs/common";
import { ThrottlerModule } from "@nestjs/throttler";
import { LoggerModule } from "nestjs-pino";
import { AuthModule } from "./auth/auth.module";
import { AIModule } from "./ai/ai.module";
import { DraftModule } from "./draft/draft.module";
import { QuestionnaireModule } from "./questionnaire/questionnaire.module";
import { ConfigModule } from "./config";
import { PrismaModule } from "./prisma";
import { RedisModule } from "./redis/redis.module";

@Module({
  imports: [
    ConfigModule, // Our new global config module
    PrismaModule, // Our new global Prisma module
    CacheModule.register(),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 50,
      },
    ]),
    LoggerModule.forRoot({
      pinoHttp: {
        transport:
          process.env.NODE_ENV !== "production"
            ? {
                target: "pino-pretty",
                options: {
                  colorize: true,
                  hideObject: true,
                  messageFormat:
                    "{msg} [{req.method}][{res.statusCode}] {req.url}",
                },
              }
            : undefined,
      },
    }),
    RedisModule,
    AuthModule,
    AIModule,
    DraftModule,
    QuestionnaireModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
