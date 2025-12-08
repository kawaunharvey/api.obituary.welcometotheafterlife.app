import { Injectable, Logger } from "@nestjs/common";
import { Env, EnvSchema } from "./env.schema";

@Injectable()
export class ConfigService {
  private readonly logger = new Logger(ConfigService.name);
  private readonly env: Env;

  constructor() {
    const parsed = EnvSchema.safeParse(process.env);
    if (!parsed.success) {
      const message = `Invalid environment configuration:\n${parsed.error.issues
        .map((e) => ` - ${e.path.join(".")}: ${e.message}`)
        .join("\n")}`;
      this.logger.error(message);
      throw new Error(message);
    }
    this.env = parsed.data;
  }

  get<K extends keyof Env>(key: K): Env[K] {
    return this.env[key];
  }

  getAll(): Env {
    return this.env;
  }

  /** Convenience: OpenAI configuration */
  getOpenAIConfig() {
    return {
      apiKey: this.env.OPENAI_API_KEY,
      model: this.env.OPENAI_MODEL,
      maxTokens: this.env.OPENAI_MAX_TOKENS,
      temperature: this.env.OPENAI_TEMPERATURE,
    };
  }

  /** Convenience: cost tracking configuration */
  getCostConfig() {
    return {
      gpt4oMiniInputCostPer1M: this.env.GPT4O_MINI_INPUT_COST_PER_1M,
      gpt4oMiniOutputCostPer1M: this.env.GPT4O_MINI_OUTPUT_COST_PER_1M,
    };
  }

  /** Convenience: Upstash REST config */
  getUpstashConfig() {
    return {
      url: this.env.UPSTASH_REDIS_REST_URL,
      token: this.env.UPSTASH_REDIS_REST_TOKEN,
    };
  }
}
