import type { Request } from "express";
import { createAiProvider, type AiProvider } from "@repo/providers/ai";
import { LocalStorageProvider, type StorageProvider } from "@repo/providers/storage";
import { getAuth, type Auth } from "../auth/index.js";
import { getEnv } from "../config/env.js";
import { getDb, type Db } from "../db/index.js";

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
  return (
    (req.app.get("storage") as StorageProvider | undefined) ?? new LocalStorageProvider(getEnv().UPLOAD_DIR)
  );
}
