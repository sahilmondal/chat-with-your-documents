import { z } from "zod";

const EnvSchema = z.object({
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3001"),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().min(1).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  CORS_ORIGIN: z.string().min(1).default("http://localhost:3000"),
  UPLOAD_DIR: z.string().min(1).default("./uploads"),
  GEMINI_CHAT_MODEL: z.string().min(1).default("gemini-2.5-flash"),
  GEMINI_SUMMARY_MODEL: z.string().min(1).default("gemini-2.5-flash-lite"),
  GEMINI_EMBEDDING_MODEL: z.string().min(1).default("gemini-embedding-001"),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

/** Lazily parses env so offline scripts (openapi codegen) can import the app graph safely. */
export function getEnv(): Env {
  if (!cached) cached = EnvSchema.parse(process.env);
  return cached;
}

/** For tests that mutate process.env between cases. */
export function resetEnvCache(): void {
  cached = null;
}

export function corsOrigins(env: Env = getEnv()): string[] {
  return env.CORS_ORIGIN.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
