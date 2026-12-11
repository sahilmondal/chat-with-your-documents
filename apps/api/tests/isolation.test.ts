import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db/index.js";
import { REFUSAL_TEXT } from "../src/services/chat.service.js";
import { authHeader, closeTestDb, getTestDb, signUp, testContext, truncateAll, type TestContext } from "./helpers.js";

describe("strict multi-tenant isolation (http)", () => {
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

  async function uploadAs(token: string, text = "Alice secret content about penguins.") {
    const res = await ctx.agent
      .post("/api/documents")
      .set(authHeader(token))
      .field("title", "Alice Doc")
      .attach("file", Buffer.from(text), { filename: "alice.txt", contentType: "text/plain" });
    expect(res.status).toBe(201);
    return res.body as { document: { id: string }; activeVersion: { id: string } };
  }

  it("user B sees none of user A's documents", async () => {
    const a = await signUp(ctx.agent, "alice@example.com");
    const b = await signUp(ctx.agent, "bob@example.com");
    const doc = await uploadAs(a.token);

    const list = await ctx.agent.get("/api/documents").set(authHeader(b.token));
    expect(list.status).toBe(200);
    expect(list.body).toEqual([]);

    for (const [method, path] of [
      ["get", `/api/documents/${doc.document.id}`],
      ["get", `/api/documents/${doc.document.id}/chunks`],
      ["get", `/api/documents/${doc.document.id}/versions/${doc.activeVersion.id}/file`],
      ["delete", `/api/documents/${doc.document.id}`],
    ] as const) {
      const res = await ctx.agent[method](path).set(authHeader(b.token));
      expect(res.status).toBe(404);
    }
    const v = await ctx.agent
      .post(`/api/documents/${doc.document.id}/versions`)
      .set(authHeader(b.token))
      .attach("file", Buffer.from("hijack"), { filename: "h.txt", contentType: "text/plain" });
    expect(v.status).toBe(404);

    // A's data untouched.
    const mine = await ctx.agent.get("/api/documents").set(authHeader(a.token));
    expect(mine.body).toHaveLength(1);
  });

  it("user B cannot read or use user A's chat sessions", async () => {
    const a = await signUp(ctx.agent, "alice2@example.com");
    const b = await signUp(ctx.agent, "bob2@example.com");
    const doc = await uploadAs(a.token);

    const created = await ctx.agent
      .post("/api/chat/sessions")
      .set(authHeader(a.token))
      .send({ title: "Alice chat", documentIds: [doc.document.id] });
    expect(created.status).toBe(201);
    const sessionId = created.body.id as string;

    for (const [method, path] of [
      ["get", `/api/chat/sessions/${sessionId}`],
      ["patch", `/api/chat/sessions/${sessionId}`],
      ["delete", `/api/chat/sessions/${sessionId}`],
    ] as const) {
      const res = await ctx.agent[method](path).set(authHeader(b.token)).send({ title: "x" });
      expect(res.status).toBe(404);
    }

    // B cannot scope their own chat onto A's document.
    const bSession = await ctx.agent.post("/api/chat/sessions").set(authHeader(b.token)).send({});
    const scoped = await ctx.agent
      .post(`/api/chat/sessions/${bSession.body.id}/messages`)
      .set(authHeader(b.token))
      .send({ content: "Tell me about penguins.", documentIds: [doc.document.id] });
    expect(scoped.status).toBe(404);

    // And an unscoped chat for B finds nothing of A's (strict retrieval isolation).
    const res = await ctx.agent
      .post(`/api/chat/sessions/${bSession.body.id}/messages`)
      .set(authHeader(b.token))
      .send({ content: "Tell me about penguins." });
    expect(res.status).toBe(200);
    expect(res.text).toContain(REFUSAL_TEXT);
    expect(res.text).not.toContain("penguins.");
  });
});
