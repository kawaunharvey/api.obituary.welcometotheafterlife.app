import { CacheModule } from "@nestjs/cache-manager";
import { Module } from "@nestjs/common";
import { ThrottlerModule } from "@nestjs/throttler";
import { LoggerModule } from "nestjs-pino";
import { AuthModule } from "./auth/auth.module";
import { AIModule } from "./ai/ai.module";
import { DraftModule } from "./draft/draft.module";
import { QuestionnaireModule } from "./questionnaire/questionnaire.module";
import { ConfigModule, ConfigService } from "./config";
import { PrismaModule } from "./prisma";
import { RedisModule } from "./redis/redis.module";
import { AppController } from "./app.controller";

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
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        pinoHttp: {
          transport:
            configService.get("NODE_ENV") === "development"
              ? {
                  target: "pino-pretty",
                  options: {
                    colorize: true,
                    translateTime: "HH:MM:ss Z",

                    ignore: "pid,hostname",
                    // hideObject: true,
                    messageFormat:
                      "{msg} [{req.method}][{res.statusCode}] {req.url}",
                  },
                }
              : undefined,
          level:
            configService.get("NODE_ENV") === "development" ? "debug" : "info",
          customProps: () => ({ service: "app-service-obituary" }),
          redact: [
            "req.headers.authorization",
            "req.headers.cookie",
            "req.body.password",
          ],
          serializers: {
            req: (req) => ({
              method: req.method,
              url: req.url,
              id: req.id,
              body: req.raw.body,
              // userAgent: req.headers["user-agent"],
            }),
            res: (res) => ({
              statusCode: res.statusCode,
              responseTime: res.responseTime,
            }),
          },
        },
      }),
    }),
    RedisModule,
    AuthModule,
    AIModule,
    DraftModule,
    QuestionnaireModule,
  ],
  controllers: [AppController],
  providers: [],
})
export class AppModule {}
