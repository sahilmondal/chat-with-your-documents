import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { count, eq, type SQL } from "drizzle-orm";
import type { Db } from "../src/db/index.js";
import { chatMessages, documentChunks } from "../src/db/schema.js";
import { authHeader, closeTestDb, getTestDb, signUp, testContext, truncateAll, type TestContext } from "./helpers.js";

async function chunkCount(db: Db, where?: SQL): Promise<number> {
  const rows = await db.select({ total: count() }).from(documentChunks).where(where);
  return Number(rows[0]?.total ?? 0);
}

async function messageCount(db: Db, where?: SQL): Promise<number> {
  const rows = await db.select({ total: count() }).from(chatMessages).where(where);
  return Number(rows[0]?.total ?? 0);
}

describe("hard deletion", () => {
  let ctx: TestContext;
  let db: Db;
  beforeAll(async () => {
    ctx = await testContext();
    db = await getTestDb();
  });
  afterAll(closeTestDb);
  beforeEach(async () => {
    await truncateAll(db);
  });

  it("DELETE /api/documents/:id removes rows, chunks, and stored files", async () => {
    const { token, userId } = await signUp(ctx.agent);
    const up = await ctx.agent
      .post("/api/documents")
      .set(authHeader(token))
      .field("title", "Doomed")
      .attach("file", Buffer.from("content to forget entirely"), { filename: "doomed.txt", contentType: "text/plain" });
    expect(up.status).toBe(201);
    const docId = up.body.document.id as string;
    const versionId = up.body.activeVersion.id as string;

    expect(await chunkCount(db)).toBeGreaterThan(0);
    expect(await ctx.storage.exists(`${userId}/${docId}`)).toBe(true);

    const del = await ctx.agent.delete(`/api/documents/${docId}`).set(authHeader(token));
    expect(del.status).toBe(204);

    expect(await ctx.agent.get(`/api/documents/${docId}`).set(authHeader(token))).toMatchObject({ status: 404 });
    expect(await chunkCount(db, eq(documentChunks.versionId, versionId))).toBe(0);
    expect(await ctx.storage.exists(`${userId}/${docId}`)).toBe(false);
  });

  it("DELETE /api/chat/sessions/:id removes the session and its messages", async () => {
    const { token } = await signUp(ctx.agent);
    const created = await ctx.agent.post("/api/chat/sessions").set(authHeader(token)).send({ title: "Temp" });
    const sessionId = created.body.id as string;
    const msg = await ctx.agent
      .post(`/api/chat/sessions/${sessionId}/messages`)
      .set(authHeader(token))
      .send({ content: "Hello?" });
    expect(msg.status).toBe(200);

    expect(await messageCount(db, eq(chatMessages.sessionId, sessionId))).toBe(2); // user + refusal

    const del = await ctx.agent.delete(`/api/chat/sessions/${sessionId}`).set(authHeader(token));
    expect(del.status).toBe(204);
    expect(await ctx.agent.get(`/api/chat/sessions/${sessionId}`).set(authHeader(token))).toMatchObject({ status: 404 });
    expect(await messageCount(db, eq(chatMessages.sessionId, sessionId))).toBe(0);
  });
});
