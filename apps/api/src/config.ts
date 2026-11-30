import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_PATH: z.string().default("./reviewpilot.db"),
  GITHUB_TOKEN: z.string().default(""),
  GITHUB_WEBHOOK_SECRET: z.string().default(""),
  LLM_PROVIDER: z.enum(["mock", "openai"]).default("mock"),
  LLM_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
  LLM_API_KEY: z.string().default(""),
  LLM_MODEL: z.string().default("gpt-4o-mini"),
});

export type Config = z.infer<typeof envSchema>;

/**
 * Parse and validate configuration from the environment.
 * Throws a readable error if the environment is misconfigured so the
 * process fails fast at startup rather than deep inside a request.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
