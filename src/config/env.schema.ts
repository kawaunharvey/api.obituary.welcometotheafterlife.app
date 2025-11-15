import { z } from "zod";

export const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("production"),
  PORT: z.coerce.number().default(3000),

  DATABASE_URI: z.string().min(1, "DATABASE_URI is required"),

  // --- Authentication ---
  JWT_SECRET: z.string().min(1, "JWT_SECRET is required"),

  // --- Redis (Upstash REST) ---
  UPSTASH_REDIS_REST_URL: z
    .string()
    .url("UPSTASH_REDIS_REST_URL must be a valid URL"),
  UPSTASH_REDIS_REST_TOKEN: z
    .string()
    .min(1, "UPSTASH_REDIS_REST_TOKEN is required"),

  // --- OpenAI Configuration ---
  OPENAI_API_KEY: z.string().min(1, "OPENAI_API_KEY is required"),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),
  OPENAI_MAX_TOKENS: z.coerce.number().default(2000),
  OPENAI_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.7),

  // --- Costs (for tracking) ---
  GPT4O_MINI_INPUT_COST_PER_1M: z.coerce.number().default(0.15),
  GPT4O_MINI_OUTPUT_COST_PER_1M: z.coerce.number().default(0.6),

  // --- Google Cloud (optional, for future use) ---
  GCP_PROJECT_ID: z.string().optional(),
  GCP_SERVICE_ACCOUNT_EMAIL: z.string().optional(),
  GCP_PRIVATE_KEY: z
    .string()
    .optional()
    .transform((key) => key?.replace(/\\n/g, "\n")),

  // --- External Services ---
  AFTERLIFE_SERVICE_API_KEY: z.string().optional(),
});

export type Env = z.infer<typeof EnvSchema>;
