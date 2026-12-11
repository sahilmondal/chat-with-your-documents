import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { toNodeHandler } from "better-auth/node";
import { NotFoundError } from "@repo/common";
import type { AiProvider } from "@repo/providers/ai";
import type { StorageProvider } from "@repo/providers/storage";
import { getAuth } from "./auth/index.js";
import { corsOrigins, getEnv } from "./config/env.js";
import type { Db } from "./db/index.js";
import { asyncHandler, errorHandler } from "./middleware/error.js";
import { rateLimit } from "./middleware/rate-limit.js";
import { buildOpenApiDocument } from "./openapi/registry.js";
import { chatRouter } from "./routes/chat.routes.js";
import { documentsRouter } from "./routes/documents.routes.js";
import { healthRouter } from "./routes/health.routes.js";

import type { IngestionQueue } from "./services/ingestion.service.js";

export interface AppDeps {
  db?: Db;
  ai?: AiProvider;
  storage?: StorageProvider;
  queue?: IngestionQueue | null;
}

export function createApp(deps: AppDeps = {}): Express {
  const env = getEnv();
  const app = express();
  app.set("trust proxy", 1);
  if (deps.db) app.set("db", deps.db);
  if (deps.ai) app.set("ai", deps.ai);
  if (deps.storage) app.set("storage", deps.storage);
  if (deps.queue !== undefined) app.set("queue", deps.queue);

  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(
    cors({
      origin: corsOrigins(env),
      credentials: true,
      exposedHeaders: ["set-auth-token"],
    }),
  );
  app.use(cookieParser());

  // Better Auth BEFORE express.json(), preserving the full /api/auth/* path.
  app.all("/api/auth/*", toNodeHandler(getAuth(deps.db)));

  app.use(express.json({ limit: "1mb" }));

  app.get("/openapi.json", (_req, res) => {
    res.json(buildOpenApiDocument());
  });
  app.use("/api/health", healthRouter);
  app.use("/api/documents", rateLimit({ windowMs: 60_000, max: 120, keyPrefix: "docs" }), documentsRouter);
  app.use("/api/chat", rateLimit({ windowMs: 60_000, max: 60, keyPrefix: "chat" }), chatRouter);

  app.use(
    asyncHandler(async (req) => {
      throw new NotFoundError(`Route not found: ${req.method} ${req.path}`);
    }),
  );
  app.use(errorHandler);

  return app;
}
