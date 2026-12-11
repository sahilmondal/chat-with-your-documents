import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { vector } from "@electric-sql/pglite-pgvector";
import type { AiProvider } from "@repo/providers/ai";
import { LocalStorageProvider } from "@repo/providers/storage";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import request from "supertest";
import { expect } from "vitest";
import { createApp } from "../src/app.js";
import { resetEnvCache } from "../src/config/env.js";
import type { Db } from "../src/db/index.js";
import { migrationsFolderPath } from "../src/db/migrate.js";
import { documentChunks, documents, documentVersions, user } from "../src/db/schema.js";

// --- Test env (must be set before any getEnv() call) ---
process.env.BETTER_AUTH_SECRET ??= "test-secret-0123456789abcdef-0123456789abcdef";
process.env.BETTER_AUTH_URL ??= "http://localhost:3001";
process.env.CORS_ORIGIN ??= "http://localhost:3000";
process.env.DATABASE_URL ??= "postgres://test:test@localhost:1/test"; // unused; PGlite is injected
resetEnvCache();

let pglite: PGlite | null = null;
let db: Db | null = null;

/**
 * Hermetic Postgres (PGlite + pgvector + pgcrypto) bootstrapped with the real
 * production DDL. One instance per test file process; truncate between tests.
 */
export async function getTestDb(): Promise<Db> {
  if (!db) {
    pglite = await PGlite.create({ extensions: { vector, pgcrypto } });
    const pg = drizzle(pglite);
    await pg.execute(sql.raw("CREATE EXTENSION IF NOT EXISTS vector"));
    await pg.execute(sql.raw("CREATE EXTENSION IF NOT EXISTS pgcrypto"));
    await migrate(pg, { migrationsFolder: migrationsFolderPath() });
    db = pg as unknown as Db;
  }
  return db;
}

export async function closeTestDb(): Promise<void> {
  await pglite?.close().catch(() => {});
  pglite = null;
  db = null;
}

export async function truncateAll(tdb: Db): Promise<void> {
  await tdb.execute(
    sql.raw(
      `TRUNCATE chat_messages, chat_sessions, document_chunks, document_versions, documents, verification, account, session, "user" CASCADE`,
    ),
  );
}

/** Deterministic pseudo-random unit vector (seeded; same seed => similarity 1). */
export function fakeVector(seed: number, dim = 768): number[] {
  const v: number[] = [];
  let s = (seed + 1) * 2654435761;
  for (let i = 0; i < dim; i++) {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) >>> 0) % 2147483647;
    v.push((s % 2000) / 1000 - 1);
  }
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => x / norm);
}

/** Axis-aligned unit vector; e_i vs e_j (i≠j) have similarity exactly 0. */
export function axisVector(axis: number, dim = 768): number[] {
  const v = new Array<number>(dim).fill(0);
  v[axis % dim] = 1;
  return v;
}

export function fakeAi(overrides: Partial<AiProvider> = {}): AiProvider {
  return {
    embedTexts: async (texts) => texts.map((_, i) => fakeVector(1000 + i)),
    embedQuery: async () => fakeVector(1000),
    generateDocumentMetadata: async () => ({
      summary: "Test summary",
      keyTopics: ["alpha", "beta", "gamma"],
      suggestedQuestions: ["What is this?", "Why does it matter?", "What next?"],
    }),
    streamGroundedAnswer: async function* ({ chunks }) {
      yield `Answer citing [1] from ${chunks.length} chunk(s).`;
    },
    ...overrides,
  };
}

export function testStorage(): LocalStorageProvider {
  return new LocalStorageProvider(mkdtempSync(join(tmpdir(), "doclens-test-")));
}

export interface TestContext {
  db: Db;
  agent: request.Agent;
  ai: AiProvider;
  storage: LocalStorageProvider;
}

export async function testContext(ai: AiProvider = fakeAi()): Promise<TestContext> {
  const db = await getTestDb();
  const storage = testStorage();
  const app = createApp({ db, ai, storage });
  return { db, storage, ai, agent: request(app) };
}

let userSeq = 0;

/** Full HTTP sign-up through the mounted Better Auth handler. */
export async function signUp(
  agent: request.Agent,
  email = `user-${Date.now()}-${userSeq++}@example.com`,
): Promise<{ userId: string; token: string }> {
  const res = await agent
    .post("/api/auth/sign-up/email")
    .send({ name: "Test User", email, password: "password-123" });
  expect(res.status).toBe(200);
  const token: string | undefined =
    res.headers["set-auth-token"] ?? res.body?.token ?? res.body?.session?.token;
  expect(token, "expected a bearer token from sign-up").toBeTruthy();
  return { userId: res.body.user.id as string, token: token! };
}

export const authHeader = (token: string): { Authorization: string } => ({ Authorization: `Bearer ${token}` });

export async function seedUser(db: Db, id: string): Promise<void> {
  const now = new Date();
  await db.insert(user).values({ id, name: `User ${id}`, email: `${id}@example.com`, emailVerified: false, createdAt: now, updatedAt: now });
}

export interface SeedChunk {
  content: string;
  embedding?: number[];
  pageNumber?: number | null;
  sectionTitle?: string | null;
  chunkType?: "text" | "table";
}

export async function seedDocument(
  db: Db,
  opts: {
    userId: string;
    title?: string;
    documentId?: string;
    versionNumber?: number;
    isActive?: boolean;
    status?: "processing" | "ready" | "failed";
    chunks?: SeedChunk[];
  },
): Promise<{ documentId: string; versionId: string }> {
  let documentId = opts.documentId;
  if (!documentId) {
    const [doc] = await db
      .insert(documents)
      .values({ userId: opts.userId, title: opts.title ?? "Seed Doc" })
      .returning({ id: documents.id });
    documentId = doc!.id;
  }
  const [ver] = await db
    .insert(documentVersions)
    .values({
      documentId,
      userId: opts.userId,
      versionNumber: opts.versionNumber ?? 1,
      fileName: "seed.txt",
      mimeType: "text/plain",
      fileSize: 10,
      storagePath: `${opts.userId}/${documentId}/v1/seed.txt`,
      status: opts.status ?? "ready",
      isActive: opts.isActive ?? true,
    })
    .returning({ id: documentVersions.id });
  const versionId = ver!.id;
  const chunks = opts.chunks ?? [];
  if (chunks.length > 0) {
    await db.insert(documentChunks).values(
      chunks.map((c, i) => ({
        documentId: documentId!,
        versionId,
        userId: opts.userId,
        chunkIndex: i,
        content: c.content,
        embedding: c.embedding ?? fakeVector(i),
        pageNumber: c.pageNumber ?? null,
        sectionTitle: c.sectionTitle ?? null,
        chunkType: c.chunkType ?? "text",
        tokenCount: Math.ceil(c.content.length / 4),
      })),
    );
  }
  return { documentId, versionId };
}
