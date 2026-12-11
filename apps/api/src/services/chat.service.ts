import { and, asc, desc, eq } from "drizzle-orm";
import {
  NotFoundError,
  type ChatMessage,
  type ChatSession,
  type Citation,
  type CreateSessionInput,
  type SessionDetail,
  type SseCitations,
  type SseDelta,
  type SseDone,
  type UpdateSessionInput,
} from "@repo/common";
import type { AiProvider, ChatHistoryItem, GroundingChunk } from "@repo/providers/ai";
import type { Db } from "../db/index.js";
import { chatMessages, chatSessions, documents, type ChatMessageRow } from "../db/schema.js";
import { toISO } from "./documents.service.js";
import { hybridSearch } from "./retrieval.service.js";

export const REFUSAL_TEXT = "I couldn't find this in your documents.";

export type StreamEvent = SseCitations | SseDelta | SseDone;

export interface ChatDeps {
  db: Db;
  ai: AiProvider;
}

function toSession(s: typeof chatSessions.$inferSelect): ChatSession {
  return {
    id: s.id,
    title: s.title,
    documentIds: s.documentIds,
    createdAt: toISO(s.createdAt),
    updatedAt: toISO(s.updatedAt),
  };
}

function toMessage(m: ChatMessageRow): ChatMessage {
  return {
    id: m.id,
    sessionId: m.sessionId,
    role: m.role,
    content: m.content,
    citations: m.citations,
    confidence: m.confidence,
    createdAt: toISO(m.createdAt),
  };
}

/** Every scoped document must exist AND belong to the caller. */
async function assertOwnDocuments(db: Db, userId: string, documentIds: string[]): Promise<void> {
  if (documentIds.length === 0) return;
  const rows = await db
    .select({ id: documents.id })
    .from(documents)
    .where(eq(documents.userId, userId));
  const owned = new Set(rows.map((r) => r.id));
  if (!documentIds.every((id) => owned.has(id))) throw new NotFoundError("Document not found");
}

export async function listSessions(db: Db, userId: string): Promise<ChatSession[]> {
  const rows = await db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.userId, userId))
    .orderBy(desc(chatSessions.updatedAt));
  return rows.map(toSession);
}

export async function createSession(db: Db, userId: string, input: CreateSessionInput): Promise<ChatSession> {
  if (input.documentIds) await assertOwnDocuments(db, userId, input.documentIds);
  const [row] = await db
    .insert(chatSessions)
    .values({ userId, title: input.title?.trim() || "New chat", documentIds: input.documentIds ?? null })
    .returning();
  return toSession(row!);
}

export async function getSessionDetail(db: Db, userId: string, sessionId: string): Promise<SessionDetail> {
  const [s] = await db
    .select()
    .from(chatSessions)
    .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)));
  if (!s) throw new NotFoundError("Chat session not found");
  const messages = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, sessionId))
    .orderBy(asc(chatMessages.createdAt));
  return { session: toSession(s), messages: messages.map(toMessage) };
}

export async function updateSession(
  db: Db,
  userId: string,
  sessionId: string,
  input: UpdateSessionInput,
): Promise<ChatSession> {
  const [s] = await db
    .select()
    .from(chatSessions)
    .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)));
  if (!s) throw new NotFoundError("Chat session not found");
  if (input.documentIds) await assertOwnDocuments(db, userId, input.documentIds);
  const [row] = await db
    .update(chatSessions)
    .set({
      ...(input.title !== undefined ? { title: input.title.trim() || s.title } : {}),
      ...(input.documentIds !== undefined ? { documentIds: input.documentIds } : {}),
    })
    .where(eq(chatSessions.id, sessionId))
    .returning();
  return toSession(row!);
}

/** Hard-deletes the session; messages cascade. */
export async function deleteSession(db: Db, userId: string, sessionId: string): Promise<void> {
  const [s] = await db
    .select({ id: chatSessions.id })
    .from(chatSessions)
    .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)));
  if (!s) throw new NotFoundError("Chat session not found");
  await db.delete(chatSessions).where(eq(chatSessions.id, sessionId));
}

const quoteOf = (content: string): string => content.replace(/\s+/g, " ").trim().slice(0, 200);

/**
 * Persists the user message, runs hybrid retrieval, and streams
 * `citations` -> `delta`* -> `done`, persisting the final assistant message.
 */
export async function* sendMessageStream(
  deps: ChatDeps,
  input: { userId: string; sessionId: string; content: string; documentIds?: string[] },
): AsyncGenerator<StreamEvent> {
  const [s] = await deps.db
    .select()
    .from(chatSessions)
    .where(and(eq(chatSessions.id, input.sessionId), eq(chatSessions.userId, input.userId)));
  if (!s) throw new NotFoundError("Chat session not found");
  if (input.documentIds) await assertOwnDocuments(deps.db, input.userId, input.documentIds);
  const scope = input.documentIds ?? s.documentIds ?? null;

  const [userMsg] = await deps.db
    .insert(chatMessages)
    .values({ sessionId: s.id, userId: input.userId, role: "user", content: input.content })
    .returning();

  const queryEmbedding = await deps.ai.embedQuery(input.content);
  const { chunks, confidence } = await hybridSearch(deps.db, {
    userId: input.userId,
    query: input.content,
    queryEmbedding,
    documentIds: scope,
  });

  const citations: Citation[] = chunks.map((c, i) => ({
    index: i + 1,
    documentId: c.documentId,
    versionId: c.versionId,
    chunkId: c.id,
    pageNumber: c.pageNumber,
    sectionTitle: c.sectionTitle,
    quote: quoteOf(c.content),
  }));
  yield {
    type: "citations",
    citations,
    confidence,
    chunks: chunks.map((c) => ({
      id: c.id,
      chunkIndex: c.chunkIndex,
      content: c.content,
      pageNumber: c.pageNumber,
      sectionTitle: c.sectionTitle,
      chunkType: (c.chunkType === "table" ? "table" : "text") as "text" | "table",
      tokenCount: null,
    })),
  };

  if (chunks.length === 0 || confidence === "insufficient") {
    const [msg] = await deps.db
      .insert(chatMessages)
      .values({
        sessionId: s.id,
        userId: input.userId,
        role: "assistant",
        content: REFUSAL_TEXT,
        citations: [],
        confidence: "insufficient",
      })
      .returning();
    yield { type: "delta", text: REFUSAL_TEXT };
    yield { type: "done", message: toMessage(msg!) };
    return;
  }

  const prior = await deps.db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, s.id))
    .orderBy(desc(chatMessages.createdAt))
    .limit(11);
  const history: ChatHistoryItem[] = prior
    .filter((m) => m.id !== userMsg!.id)
    .reverse()
    .map((m) => ({ role: m.role, content: m.content }));
  const grounding: GroundingChunk[] = chunks.map((c, i) => ({
    index: i + 1,
    content: c.content,
    pageNumber: c.pageNumber,
    sectionTitle: c.sectionTitle,
  }));

  let full = "";
  for await (const text of deps.ai.streamGroundedAnswer({ question: input.content, history, chunks: grounding })) {
    full += text;
    yield { type: "delta", text };
  }
  if (!full.trim()) full = "I couldn't generate a response. Please try again.";

  // If the model explicitly refused, clear unused citations and downgrade confidence.
  const isRefusal = full.trim().startsWith(REFUSAL_TEXT);
  const referenced = new Set(
    [...full.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= citations.length),
  );
  const verified = isRefusal
    ? []
    : referenced.size > 0
      ? citations.filter((c) => referenced.has(c.index))
      : citations;
  const finalConfidence = isRefusal ? "insufficient" : confidence;

  const [msg] = await deps.db
    .insert(chatMessages)
    .values({
      sessionId: s.id,
      userId: input.userId,
      role: "assistant",
      content: full,
      citations: verified,
      confidence: finalConfidence,
    })
    .returning();
  yield { type: "done", message: toMessage(msg!) };
}
