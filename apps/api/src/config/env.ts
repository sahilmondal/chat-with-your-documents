import { z } from "zod";

const optionalNonEmpty = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().min(1).optional(),
);

const optionalUrl = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().url().optional(),
);

const optionalBool = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z
    .union([z.boolean(), z.enum(["true", "false"])])
    .optional()
    .transform((v) => v === true || v === "true"),
);

const EnvSchema = z
  .object({
    DATABASE_URL: z.string().min(1),
    BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    BETTER_AUTH_URL: z.string().url().default("http://localhost:3001"),
    GOOGLE_GENERATIVE_AI_API_KEY: optionalNonEmpty,
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    CORS_ORIGIN: z.string().min(1).default("http://localhost:3000"),
    DB_PREPARE: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z
        .union([z.boolean(), z.enum(["true", "false"])])
        .optional()
        .transform((v) => (v === undefined ? undefined : v === true || v === "true")),
    ),
    AUTO_MIGRATE: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z
        .union([z.boolean(), z.enum(["true", "false"])])
        .default(true)
        .transform((v) => v === true || v === "true"),
    ),
    REDIS_URL: optionalNonEmpty,
    RUN_WORKER: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z
        .union([z.boolean(), z.enum(["true", "false"])])
        .default(true)
        .transform((v) => v === true || v === "true"),
    ),
    STORAGE_PROVIDER: z.enum(["auto", "s3", "local"]).default("auto"),
    UPLOAD_DIR: z.string().min(1).default("./uploads"),
    S3_BUCKET: optionalNonEmpty,
    S3_ENDPOINT: optionalUrl,
    S3_REGION: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().min(1).default("auto"),
    ),
    S3_ACCESS_KEY_ID: optionalNonEmpty,
    S3_SECRET_ACCESS_KEY: optionalNonEmpty,
    S3_FORCE_PATH_STYLE: optionalBool,
    S3_PREFIX: optionalNonEmpty,
    GEMINI_CHAT_MODEL: z.string().min(1).default("gemini-2.5-flash"),
    GEMINI_SUMMARY_MODEL: z.string().min(1).default("gemini-2.5-flash-lite"),
    GEMINI_EMBEDDING_MODEL: z.string().min(1).default("gemini-embedding-001"),
  })
  .superRefine((env, ctx) => {
    const anyS3 = Boolean(env.S3_BUCKET || env.S3_ACCESS_KEY_ID || env.S3_SECRET_ACCESS_KEY || env.S3_ENDPOINT);
    if (env.STORAGE_PROVIDER === "s3" || (env.STORAGE_PROVIDER === "auto" && anyS3)) {
      for (const field of ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const) {
        if (!env[field]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [field],
            message: `${field} is required when S3/R2 storage is enabled`,
          });
        }
      }
    }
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
