import type { Request } from "express";
import { createAiProvider, type AiProvider } from "@repo/providers/ai";
import { createStorageProvider, type StorageProvider } from "@repo/providers/storage";
import { getAuth, type Auth } from "../auth/index.js";
import { getEnv } from "../config/env.js";
import { getDb, type Db } from "../db/index.js";
import { getBullMqIngestionQueue } from "../queue/ingestion.queue.js";
import type { IngestionQueue } from "../services/ingestion.service.js";

/** Builds the primary S3/R2 storage provider when configured, falling back to local disk. */
export function createConfiguredStorage(): StorageProvider {
  const env = getEnv();
  return createStorageProvider({
    mode: env.STORAGE_PROVIDER,
    uploadDir: env.UPLOAD_DIR,
    s3: {
      bucket: env.S3_BUCKET,
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      prefix: env.S3_PREFIX,
    },
  });
}

/**
 * Request-scoped dependencies. `createApp()` may override them via `app.locals`
 * (tests inject a PGlite database, fake AI, and temp storage); otherwise the
 * production singletons are used.
 */
export function reqDb(req: Request): Db {
  return (req.app.get("db") as Db | undefined) ?? getDb().db;
}

export function reqAuth(req: Request): Auth {
  return getAuth(reqDb(req));
}

export function reqAi(req: Request): AiProvider {
  return (req.app.get("ai") as AiProvider | undefined) ?? createAiProvider();
}

export function reqStorage(req: Request): StorageProvider {
  return (req.app.get("storage") as StorageProvider | undefined) ?? createConfiguredStorage();
}

export function reqQueue(req: Request): IngestionQueue | null {
  const injected = req.app.get("queue") as IngestionQueue | null | undefined;
  if (injected !== undefined) return injected;
  const redisUrl = getEnv().REDIS_URL;
  return redisUrl ? getBullMqIngestionQueue(redisUrl) : null;
}
