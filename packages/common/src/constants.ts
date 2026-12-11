/** Max upload size: 25 MB (matches multer limit + OpenAPI docs). */
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;

/** MIME types accepted for document upload. */
export const SUPPORTED_MIME_TYPES = [
  "application/pdf",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/markdown",
  "text/plain",
] as const;

export type SupportedMimeType = (typeof SUPPORTED_MIME_TYPES)[number];

export function isSupportedMimeType(mime: string): mime is SupportedMimeType {
  return (SUPPORTED_MIME_TYPES as readonly string[]).includes(mime);
}

/** File extensions mapped to their canonical MIME type (for clients that omit MIME). */
export const EXTENSION_TO_MIME: Record<string, SupportedMimeType> = {
  ".pdf": "application/pdf",
  ".csv": "text/csv",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".txt": "text/plain",
};

/** Embedding vector width; must match the DB `vector(n)` column and the AI provider output. */
export const EMBEDDING_DIMENSIONS = 768;

/** Table-preserving chunker defaults (token counts are ~chars/4 estimates). */
export const CHUNKING = {
  maxTokens: 700,
  overlapTokens: 100,
  charsPerToken: 4,
} as const;

/** Hybrid retrieval (RRF) + relevance gating defaults. */
export const RELEVANCE = {
  /** Minimum cosine similarity for a vector hit to count as supporting evidence. */
  minVectorSimilarity: 0.35,
  /** Minimum Postgres ts_rank for a keyword hit to count as supporting evidence. */
  minFtsRank: 0.02,
  /** RRF constant k in score = 1 / (k + rank). */
  rrfK: 60,
  /** Candidates pulled per retrieval channel before fusion. */
  perChannelLimit: 20,
  /** Chunks passed to the chat model after fusion. */
  topK: 8,
  /** Confidence bands applied to the top fused chunk's vector similarity. */
  highConfidenceMin: 0.7,
  mediumConfidenceMin: 0.5,
} as const;
