import "./openapi.js";
import { z } from "zod";
import { DateTimeSchema, PaginatedMetaSchema } from "./common.js";

export const DocumentVersionStatusSchema = z.enum(["processing", "ready", "failed"]).openapi("DocumentVersionStatus");
export type DocumentVersionStatus = z.infer<typeof DocumentVersionStatusSchema>;

export const ChunkTypeSchema = z.enum(["text", "table"]).openapi("ChunkType");
export type ChunkType = z.infer<typeof ChunkTypeSchema>;

export const DocumentSchema = z
  .object({
    id: z.string().uuid().openapi({ example: "3fa85f64-5717-4562-b3fc-2c963f66afa6" }),
    title: z.string().openapi({ example: "Q3 Financial Report.pdf" }),
    createdAt: DateTimeSchema,
    updatedAt: DateTimeSchema,
  })
  .openapi("Document");
export type Document = z.infer<typeof DocumentSchema>;

export const DocumentVersionSchema = z
  .object({
    id: z.string().uuid(),
    documentId: z.string().uuid(),
    versionNumber: z.number().int().min(1).openapi({ example: 2 }),
    fileName: z.string().openapi({ example: "Q3 Financial Report.pdf" }),
    mimeType: z.string().openapi({ example: "application/pdf" }),
    fileSize: z.number().int().min(0).openapi({ example: 1048576 }),
    status: DocumentVersionStatusSchema,
    isActive: z.boolean().openapi({ example: true }),
    pageCount: z.number().int().min(0).openapi({ example: 12 }),
    summary: z.string().nullable().openapi({ example: "Q3 revenue grew 18% QoQ..." }),
    keyTopics: z.array(z.string()).nullable().openapi({ example: ["Revenue", "Churn"] }),
    suggestedQuestions: z.array(z.string()).nullable().openapi({ example: ["What was Q3 revenue?"] }),
    createdAt: DateTimeSchema,
  })
  .openapi("DocumentVersion");
export type DocumentVersion = z.infer<typeof DocumentVersionSchema>;

/** `GET /api/documents` list item: document + active/latest version + version count. */
export const DocumentListItemSchema = DocumentSchema.extend({
  versionCount: z.number().int().min(0).openapi({ example: 2 }),
  activeVersion: DocumentVersionSchema.nullable(),
  latestVersion: DocumentVersionSchema.nullable(),
}).openapi("DocumentListItem");
export type DocumentListItem = z.infer<typeof DocumentListItemSchema>;

/** `GET /api/documents/:id` detail with full version history. */
export const DocumentDetailSchema = z
  .object({
    document: DocumentSchema,
    activeVersion: DocumentVersionSchema.nullable(),
    versions: z.array(DocumentVersionSchema),
  })
  .openapi("DocumentDetail");
export type DocumentDetail = z.infer<typeof DocumentDetailSchema>;

/** `POST /api/documents` / `POST /api/documents/:id/versions` response. */
export const UploadResponseSchema = DocumentDetailSchema.openapi("UploadResponse");
export type UploadResponse = z.infer<typeof UploadResponseSchema>;

/** Indexed chunk preview (embeddings are never exposed). */
export const DocumentChunkPreviewSchema = z
  .object({
    id: z.string().uuid(),
    chunkIndex: z.number().int().min(0),
    content: z.string(),
    pageNumber: z.number().int().nullable(),
    sectionTitle: z.string().nullable(),
    chunkType: ChunkTypeSchema,
    tokenCount: z.number().int().nullable(),
  })
  .openapi("DocumentChunkPreview");
export type DocumentChunkPreview = z.infer<typeof DocumentChunkPreviewSchema>;

export const ChunksResponseSchema = z
  .object({
    chunks: z.array(DocumentChunkPreviewSchema),
    meta: PaginatedMetaSchema,
  })
  .openapi("ChunksResponse");
export type ChunksResponse = z.infer<typeof ChunksResponseSchema>;

/** `POST /api/documents` multipart fields (file itself is binary in the OpenAPI doc). */
export const UploadDocumentInputSchema = z
  .object({
    title: z.string().min(1).max(255).optional().openapi({ example: "Q3 Financial Report" }),
    // Multipart fields arrive as strings; plain z.coerce.boolean() would map "false" -> true.
    replaceExisting: z
      .union([z.boolean(), z.enum(["true", "false"])])
      .optional()
      .transform((v) => v === true || v === "true")
      .openapi({ example: false }),
  })
  .openapi("UploadDocumentInput");
export type UploadDocumentInput = z.infer<typeof UploadDocumentInputSchema>;
