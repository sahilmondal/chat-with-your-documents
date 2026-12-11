import "./openapi.js";
import { z } from "zod";
import { DateTimeSchema } from "./common.js";
import { DocumentChunkPreviewSchema } from "./documents.js";

export const ConfidenceLevelSchema = z.enum(["high", "medium", "low", "insufficient"]).openapi("ConfidenceLevel");
export type ConfidenceLevel = z.infer<typeof ConfidenceLevelSchema>;

export const ChatRoleSchema = z.enum(["user", "assistant"]).openapi("ChatRole");
export type ChatRole = z.infer<typeof ChatRoleSchema>;

/** Verified citation linking an answer span to an exact chunk. */
export const CitationSchema = z
  .object({
    index: z.number().int().min(1).openapi({ example: 1 }),
    documentId: z.string().uuid(),
    versionId: z.string().uuid(),
    chunkId: z.string().uuid(),
    pageNumber: z.number().int().nullable().openapi({ example: 3 }),
    sectionTitle: z.string().nullable().openapi({ example: "Revenue" }),
    quote: z.string().openapi({ example: "Q3 revenue grew 18% quarter-over-quarter..." }),
  })
  .openapi("Citation");
export type Citation = z.infer<typeof CitationSchema>;

export const ChatMessageSchema = z
  .object({
    id: z.string().uuid(),
    sessionId: z.string().uuid(),
    role: ChatRoleSchema,
    content: z.string(),
    citations: z.array(CitationSchema).nullable(),
    confidence: ConfidenceLevelSchema.nullable(),
    createdAt: DateTimeSchema,
  })
  .openapi("ChatMessage");
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const ChatSessionSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().openapi({ example: "Q3 numbers" }),
    documentIds: z.array(z.string().uuid()).nullable().openapi({ example: null }),
    createdAt: DateTimeSchema,
    updatedAt: DateTimeSchema,
  })
  .openapi("ChatSession");
export type ChatSession = z.infer<typeof ChatSessionSchema>;

export const CreateSessionSchema = z
  .object({
    title: z.string().min(1).max(255).optional().openapi({ example: "Q3 numbers" }),
    documentIds: z.array(z.string().uuid()).max(50).optional().openapi({ example: [] }),
  })
  .openapi("CreateSessionInput");
export type CreateSessionInput = z.infer<typeof CreateSessionSchema>;

export const UpdateSessionSchema = z
  .object({
    title: z.string().min(1).max(255).optional(),
    documentIds: z.array(z.string().uuid()).max(50).nullable().optional(),
  })
  .openapi("UpdateSessionInput");
export type UpdateSessionInput = z.infer<typeof UpdateSessionSchema>;

export const SendMessageSchema = z
  .object({
    content: z.string().min(1).max(8000).openapi({ example: "What was Q3 revenue?" }),
    documentIds: z
      .array(z.string().uuid())
      .max(50)
      .optional()
      .openapi({ description: "Per-message scope override; defaults to the session filter" }),
  })
  .openapi("SendMessageInput");
export type SendMessageInput = z.infer<typeof SendMessageSchema>;

export const SessionDetailSchema = z
  .object({
    session: ChatSessionSchema,
    messages: z.array(ChatMessageSchema),
  })
  .openapi("SessionDetail");
export type SessionDetail = z.infer<typeof SessionDetailSchema>;

/** SSE event payloads for `POST /api/chat/sessions/:id/messages` (in stream order). */
export const SseCitationsSchema = z
  .object({
    type: z.literal("citations"),
    citations: z.array(CitationSchema),
    confidence: ConfidenceLevelSchema,
    chunks: z.array(DocumentChunkPreviewSchema).optional().openapi({ description: "Retrieved context previews" }),
  })
  .openapi("SseCitations");
export type SseCitations = z.infer<typeof SseCitationsSchema>;

export const SseDeltaSchema = z
  .object({ type: z.literal("delta"), text: z.string() })
  .openapi("SseDelta");
export type SseDelta = z.infer<typeof SseDeltaSchema>;

export const SseDoneSchema = z
  .object({ type: z.literal("done"), message: ChatMessageSchema })
  .openapi("SseDone");
export type SseDone = z.infer<typeof SseDoneSchema>;

export const SseErrorSchema = z
  .object({ type: z.literal("error"), code: z.string(), message: z.string() })
  .openapi("SseError");
export type SseError = z.infer<typeof SseErrorSchema>;
