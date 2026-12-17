import { z } from "zod";

const bool = z
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((v) => v === "true" || v === "1");

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined));

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  SERVICE_NAME: z.string().default("agilesaas"),

  DATABASE_URL: z.string().min(1).default("postgres://postgres:postgres@localhost:5432/agilesaas"),

  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  GITHUB_CLIENT_ID: optionalString,
  GITHUB_CLIENT_SECRET: optionalString,

  FEATURE_SOCIAL_LOGIN: bool,
  FEATURE_ORGANIZATIONS: bool,
  FEATURE_MFA: bool,
  FEATURE_PASSKEY: bool,
  FEATURE_MCP: bool,
  FEATURE_PAYMENTS: bool,
  FEATURE_AI: bool,

  POSTHOG_KEY: optionalString,
  POSTHOG_HOST: z.string().url().default("https://us.i.posthog.com"),

  RAZORPAY_KEY_ID: optionalString,
  RAZORPAY_KEY_SECRET: optionalString,
  RAZORPAY_WEBHOOK_SECRET: optionalString,

  MAIL_PROVIDER: z.enum(["console", "smtp", "ses"]).default("console"),
  MAIL_FROM: optionalString,
  CONTACT_TO_EMAIL: optionalString,
  SMTP_URL: optionalString,

  COMPOSIO_API_KEY: optionalString,

  AI_PROVIDER: z.enum(["bedrock", "none"]).default("bedrock"),
  AI_MODEL: z.string().default("anthropic.claude-3-5-sonnet-20240620-v1:0"),
  AWS_REGION: z.string().default("us-east-1"),

  RATE_LIMIT_STORE: z.enum(["memory", "redis"]).default("memory"),
  REDIS_URL: optionalString,

  OTEL_EXPORTER_OTLP_ENDPOINT: optionalString,
  /** Comma separated browser origins allowed to call /mcp. Empty rejects all browser origins. */
  MCP_ALLOWED_ORIGINS: optionalString,
  MCP_PORT: z.coerce.number().int().positive().default(3100),
});

export type Env = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i}`).join("\n")}`);
    this.name = "EnvValidationError";
  }
}

/**
 * Parse and validate environment variables. Throws EnvValidationError listing every problem.
 * Cross-field rules: enabled features must have their required secrets.
 */
export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    );
  }
  const env = result.data;
  const issues: string[] = [];
  if (env.FEATURE_PAYMENTS && !(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET)) {
    issues.push("FEATURE_PAYMENTS requires RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET");
  }
  if (env.MAIL_PROVIDER !== "console" && !(env.MAIL_FROM && env.CONTACT_TO_EMAIL)) {
    issues.push("MAIL_PROVIDER smtp or ses requires MAIL_FROM and CONTACT_TO_EMAIL");
  }
  if (env.MAIL_PROVIDER === "smtp" && !env.SMTP_URL) {
    issues.push("MAIL_PROVIDER=smtp requires SMTP_URL");
  }
  if (env.RATE_LIMIT_STORE === "redis" && !env.REDIS_URL) {
    issues.push("RATE_LIMIT_STORE=redis requires REDIS_URL");
  }
  if (issues.length) throw new EnvValidationError(issues);
  return env;
}

let cached: Env | undefined;
/** Lazily validated process env. Call once at process start to fail fast. */
export function getEnv(): Env {
  cached ??= parseEnv();
  return cached;
}

/** Test helper. */
export function resetEnvCache(): void {
  cached = undefined;
}
