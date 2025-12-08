import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { json, raw } from "body-parser";
import cookieParser from "cookie-parser";
import { Logger as PinoLogger } from "nestjs-pino";
import { AppModule } from "./app.module";
import pkg from "../package.json";

const PORT = process.env.PORT || 3020;

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  app.use("/webhooks/stripe", raw({ type: "application/json" }));
  app.use("/webhooks/compliancely", raw({ type: "*/*", limit: "2mb" }));

  const config = new DocumentBuilder()
    .setTitle("Draft & Questionnaire Service")
    .setDescription(
      "The API for obituary draft generation and questionnaire management",
    )
    .setVersion(pkg.version)
    .addBearerAuth(
      {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        name: "JWT",
        description: "Enter JWT token",
        in: "header",
      },
      "JWT-auth", // This name here is important for matching up with @ApiBearerAuth() in your controller!
    )
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("api", app, document);

  app.use(json());
  app.use(cookieParser()); // must come before
  app.useLogger(app.get(PinoLogger));

  const origin: (string | RegExp)[] = ["*"];
  if (process.env.NODE_ENV === "development") origin.push(/localhost/);
  app.enableCors({
    origin,
    methods: ["GET", "POST", "PATCH", "DELETE"],
  });

  app.enableShutdownHooks();
  app.getHttpAdapter().getInstance().disable("x-powered-by");

  await app.listen(PORT);

  const logger = app.get(PinoLogger);
  logger.log(`🚀 Obituary service is running on port ${PORT}`);
  logger.log(`📊 Health check: http://localhost:${PORT}/health`);
}

bootstrap().catch((error) => {
  console.error("❌ Failed to start obituary service:", error);
  process.exit(1);
});
