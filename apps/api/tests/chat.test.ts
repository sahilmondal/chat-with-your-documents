import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db/index.js";
import { REFUSAL_TEXT } from "../src/services/chat.service.js";
import { authHeader, closeTestDb, fakeAi, getTestDb, signUp, testContext, truncateAll, type TestContext } from "./helpers.js";

interface SseEvent {
  type: string;
  [key: string]: unknown;
}

function parseSse(res: { text?: string }): SseEvent[] {
  const raw = res.text ?? "";
  return raw
    .split("\n\n")
    .map((block) => block.trim())
    .filter((block) => block.startsWith("data:"))
    .map((block) => JSON.parse(block.slice(5).trim()) as SseEvent);
}

describe("grounded chat streaming (SSE)", () => {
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

  async function uploadDoc(token: string, text = "The Eiffel Tower is 330 metres tall including antennas.") {
    const res = await ctx.agent
      .post("/api/documents")
      .set(authHeader(token))
      .field("title", "Facts")
      .attach("file", Buffer.from(text), { filename: "facts.txt", contentType: "text/plain" });
    expect(res.status).toBe(201);
    return res.body as { document: { id: string }; activeVersion: { id: string } };
  }

  it("streams citations -> deltas -> done and persists verified citations", async () => {
    const { token } = await signUp(ctx.agent);
    const doc = await uploadDoc(token);
    const created = await ctx.agent.post("/api/chat/sessions").set(authHeader(token)).send({ title: "Q&A" });
    const sessionId = created.body.id as string;

    const res = await ctx.agent
      .post(`/api/chat/sessions/${sessionId}/messages`)
      .set(authHeader(token))
      .send({ content: "How tall is the Eiffel Tower?" });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");

    const events = parseSse(res);
    expect(events.map((e) => e.type)).toEqual(["citations", "delta", "done"]);

    const first = events[0]!;
    expect(first.confidence).toBe("high");
    const citations = first.citations as Array<{ index: number; chunkId: string; quote: string }>;
    expect(citations).toHaveLength(1);
    expect(citations[0]!.index).toBe(1);
    expect(citations[0]!.quote).toContain("Eiffel Tower");

    const done = events[2]!.message as { content: string; citations: unknown[]; confidence: string };
    expect(done.content).toContain("[1]");
    expect(done.citations).toHaveLength(1);
    expect(done.confidence).toBe("high");

    // Persisted: session detail shows user + assistant messages.
    const detail = await ctx.agent.get(`/api/chat/sessions/${sessionId}`).set(authHeader(token));
    expect(detail.status).toBe(200);
    expect(detail.body.messages).toHaveLength(2);
    expect(detail.body.messages[1].citations[0].documentId).toBe(doc.document.id);
  });

  it("refuses with insufficient confidence when no document supports the answer", async () => {
    const { token } = await signUp(ctx.agent);
    const created = await ctx.agent.post("/api/chat/sessions").set(authHeader(token)).send({});
    const sessionId = created.body.id as string;

    const res = await ctx.agent
      .post(`/api/chat/sessions/${sessionId}/messages`)
      .set(authHeader(token))
      .send({ content: "What is the airspeed velocity of an unladen swallow?" });
    expect(res.status).toBe(200);
    const events = parseSse(res);
    expect(events.map((e) => e.type)).toEqual(["citations", "delta", "done"]);
    expect(events[0]!.citations).toEqual([]);
    expect(events[0]!.confidence).toBe("insufficient");
    expect(events[1]!.text).toBe(REFUSAL_TEXT);
    const done = events[2]!.message as { content: string; confidence: string };
    expect(done.content).toBe(REFUSAL_TEXT);
    expect(done.confidence).toBe("insufficient");
  });

  it("clears citations and sets insufficient confidence when the model refuses despite retrieved chunks", async () => {
    const appWithRefusalAi = await testContext(
      fakeAi({
        streamGroundedAnswer: async function* () {
          yield REFUSAL_TEXT;
        },
      }),
    );
    const { token } = await signUp(appWithRefusalAi.agent);
    await appWithRefusalAi.agent
      .post("/api/documents")
      .set(authHeader(token))
      .field("title", "Facts")
      .attach("file", Buffer.from("The Eiffel Tower is 330 metres tall."), {
        filename: "facts.txt",
        contentType: "text/plain",
      });
    const created = await appWithRefusalAi.agent.post("/api/chat/sessions").set(authHeader(token)).send({});
    const res = await appWithRefusalAi.agent
      .post(`/api/chat/sessions/${created.body.id}/messages`)
      .set(authHeader(token))
      .send({ content: "The Eiffel Tower is 330 metres tall?" });
    expect(res.status).toBe(200);
    const events = parseSse(res);
    const done = events.find((e) => e.type === "done")!.message as {
      content: string;
      citations: unknown[];
      confidence: string;
    };
    expect(done.content).toBe(REFUSAL_TEXT);
    expect(done.citations).toEqual([]);
    expect(done.confidence).toBe("insufficient");
  });

  it("returns HTTP errors (not SSE) for bad session ids and bad input", async () => {
    const { token } = await signUp(ctx.agent);
    const missing = await ctx.agent
      .post("/api/chat/sessions/00000000-0000-0000-0000-000000000000/messages")
      .set(authHeader(token))
      .send({ content: "hi" });
    expect(missing.status).toBe(404);

    const created = await ctx.agent.post("/api/chat/sessions").set(authHeader(token)).send({});
    const empty = await ctx.agent
      .post(`/api/chat/sessions/${created.body.id}/messages`)
      .set(authHeader(token))
      .send({ content: "" });
    expect(empty.status).toBe(400);
  });
});
