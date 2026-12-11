import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  BadRequestError,
  EXTENSION_TO_MIME,
  MAX_FILE_SIZE_BYTES,
  NotFoundError,
  PayloadTooLargeError,
  isSupportedMimeType,
  type DocumentDetail,
  type SupportedMimeType,
} from "@repo/common";
import { createAiProvider, type AiProvider } from "@repo/providers/ai";
import { documentStoragePath, type StorageProvider } from "@repo/providers/storage";
import { type Db, getDb } from "../db/index.js";
import { documentChunks, documents, documentVersions } from "../db/schema.js";
import { createConfiguredStorage } from "../lib/context.js";
import { chunkParsedDocument } from "./chunker.service.js";
import { getDocumentDetail } from "./documents.service.js";
import { parseDocument } from "./parser.service.js";

export interface IngestionJobPayload {
  documentId: string;
  versionId: string;
  userId: string;
  storagePath: string;
  fileName: string;
  mimeType: SupportedMimeType;
}

export interface IngestionQueue {
  enqueue(payload: IngestionJobPayload): Promise<void>;
  close?(): Promise<void>;
}

export interface IngestDeps {
  db: Db;
  ai: AiProvider;
  storage: StorageProvider;
  queue?: IngestionQueue | null;
}

/** Production wiring; tests inject fakes. */
export function defaultIngestDeps(): IngestDeps {
  const { db } = getDb();
  return {
    db,
    ai: createAiProvider(),
    storage: createConfiguredStorage(),
  };
}

/** Browsers mislabel uploads (empty, octet-stream, xls-for-csv); fall back to the extension. */
export function resolveMimeType(fileName: string, mimeType: string): SupportedMimeType {
  if (isSupportedMimeType(mimeType)) return mimeType;
  const ext = fileName.slice(Math.max(0, fileName.lastIndexOf("."))).toLowerCase();
  const mapped = EXTENSION_TO_MIME[ext];
  const fuzzy = mimeType === "" || mimeType === "application/octet-stream" || mimeType === "application/vnd.ms-excel";
  if (mapped && fuzzy) return mapped;
  throw new BadRequestError(`Unsupported file type: ${mimeType || ext || "unknown"} (${fileName})`);
}

export interface IngestFile {
  userId: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

function validateUpload(file: IngestFile): SupportedMimeType {
  const mimeType = resolveMimeType(file.fileName, file.mimeType);
  if (file.buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new PayloadTooLargeError(`File exceeds the ${MAX_FILE_SIZE_BYTES / 1024 / 1024}MB limit`);
  }
  if (file.buffer.length === 0) throw new BadRequestError("File is empty");
  if (mimeType === "application/pdf" && !file.buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    throw new BadRequestError("Invalid PDF file header");
  }
  if (
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" &&
    !(file.buffer[0] === 0x50 && file.buffer[1] === 0x4b && file.buffer[2] === 0x03 && file.buffer[3] === 0x04)
  ) {
    throw new BadRequestError("Invalid DOCX archive header");
  }
  return mimeType;
}

async function prepareFromBuffer(
  ai: AiProvider,
  buffer: Buffer,
  mimeType: SupportedMimeType,
  fileName: string,
) {
  const parsed = await parseDocument(buffer, mimeType, fileName);
  const chunks = chunkParsedDocument(parsed.pages);
  if (chunks.length === 0) throw new BadRequestError("No extractable text found in file");
  const embeddings = await ai.embedTexts(chunks.map((c) => c.content));
  if (embeddings.length !== chunks.length) throw new Error("Embedding count mismatch");
  const fullText = chunks.map((c) => c.content).join("\n\n");
  const metadata = await ai.generateDocumentMetadata(fullText.slice(0, 12000), fileName);
  return { parsed, chunks, embeddings, metadata };
}

async function markFailed(db: Db, versionId: string, err: unknown): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  try {
    await db
      .update(documentVersions)
      .set({ status: "failed", error: message.slice(0, 2000) })
      .where(eq(documentVersions.id, versionId));
  } catch {
    // best effort; the original error is what matters
  }
}

async function activatePreparedVersion(
  db: Db,
  version: { id: string; documentId: string; userId: string },
  prepared: Awaited<ReturnType<typeof prepareFromBuffer>>,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(documentChunks).values(
      prepared.chunks.map((c, i) => ({
        documentId: version.documentId,
        versionId: version.id,
        userId: version.userId,
        chunkIndex: i,
        content: c.content,
        embedding: prepared.embeddings[i]!,
        pageNumber: c.pageNumber,
        sectionTitle: c.sectionTitle,
        chunkType: c.chunkType,
        tokenCount: c.tokenCount,
      })),
    );
    await tx
      .update(documentVersions)
      .set({ isActive: false })
      .where(and(eq(documentVersions.documentId, version.documentId), eq(documentVersions.isActive, true)));
    await tx
      .update(documentVersions)
      .set({
        isActive: true,
        status: "ready",
        pageCount: prepared.parsed.pageCount,
        summary: prepared.metadata.summary,
        keyTopics: prepared.metadata.keyTopics,
        suggestedQuestions: prepared.metadata.suggestedQuestions,
      })
      .where(eq(documentVersions.id, version.id));
  });
}

/**
 * Worker / async processor: reads the already-uploaded raw file from storage,
 * parses/chunks/embeds it, and atomically activates the version.
 */
export async function processIngestionJob(
  payload: IngestionJobPayload,
  deps: Pick<IngestDeps, "db" | "ai" | "storage">,
): Promise<void> {
  try {
    const buffer = await deps.storage.getBuffer(payload.storagePath);
    const prepared = await prepareFromBuffer(deps.ai, buffer, payload.mimeType, payload.fileName);
    await activatePreparedVersion(
      deps.db,
      { id: payload.versionId, documentId: payload.documentId, userId: payload.userId },
      prepared,
    );
  } catch (err) {
    await markFailed(deps.db, payload.versionId, err);
    throw err;
  }
}

async function activateVersionInline(
  deps: IngestDeps,
  version: { id: string; documentId: string; userId: string; storagePath: string; buffer: Buffer },
  prepared: Awaited<ReturnType<typeof prepareFromBuffer>>,
): Promise<void> {
  try {
    await deps.storage.put(version.storagePath, version.buffer);
    await activatePreparedVersion(deps.db, version, prepared);
  } catch (err) {
    await deps.storage.deletePrefix(version.storagePath).catch(() => {});
    await markFailed(deps.db, version.id, err);
    throw err;
  }
}

const normalizeTitle = (t: string): string => t.trim().toLowerCase();

export async function ingestNewDocument(
  input: IngestFile & { title?: string; replaceExisting?: boolean },
  deps: IngestDeps = defaultIngestDeps(),
): Promise<DocumentDetail> {
  const mimeType = validateUpload(input);
  const title = (input.title ?? input.fileName).trim() || input.fileName;

  if (input.replaceExisting) {
    const [existing] = await deps.db
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.userId, input.userId), sql`lower(${documents.title}) = ${normalizeTitle(title)}`));
    if (existing) {
      return ingestNewVersion({ ...input }, existing.id, deps);
    }
  }

  // Inline path (no Redis queue): parse/embed before creating any rows so bad uploads fail cleanly.
  const prepared = deps.queue ? null : await prepareFromBuffer(deps.ai, input.buffer, mimeType, input.fileName);

  const [doc] = await deps.db.insert(documents).values({ userId: input.userId, title }).returning({ id: documents.id });
  const documentId = doc!.id;

  const versionId = randomUUID();
  const storagePath = documentStoragePath(input.userId, documentId, versionId, input.fileName);
  await deps.db.insert(documentVersions).values({
    id: versionId,
    documentId,
    userId: input.userId,
    versionNumber: 1,
    fileName: input.fileName,
    mimeType,
    fileSize: input.buffer.length,
    storagePath,
    status: "processing",
    isActive: false,
  });

  if (deps.queue) {
    try {
      await deps.storage.put(storagePath, input.buffer);
      await deps.queue.enqueue({
        documentId,
        versionId,
        userId: input.userId,
        storagePath,
        fileName: input.fileName,
        mimeType,
      });
    } catch (err) {
      await deps.storage.deletePrefix(storagePath).catch(() => {});
      await deps.db.delete(documents).where(eq(documents.id, documentId)).catch(() => {});
      throw err;
    }
    return getDocumentDetail(deps.db, input.userId, documentId);
  }

  try {
    await activateVersionInline(deps, { id: versionId, documentId, userId: input.userId, storagePath, buffer: input.buffer }, prepared!);
  } catch (err) {
    // Brand-new document whose only version failed: remove the empty shell too.
    await deps.db.delete(documents).where(eq(documents.id, documentId)).catch(() => {});
    throw err;
  }
  return getDocumentDetail(deps.db, input.userId, documentId);
}

export async function ingestNewVersion(
  input: IngestFile,
  documentId: string,
  deps: IngestDeps = defaultIngestDeps(),
): Promise<DocumentDetail> {
  const [doc] = await deps.db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.userId, input.userId)));
  if (!doc) throw new NotFoundError("Document not found");

  const mimeType = validateUpload(input);
  const prepared = deps.queue ? null : await prepareFromBuffer(deps.ai, input.buffer, mimeType, input.fileName);

  const [latest] = await deps.db
    .select({ n: documentVersions.versionNumber })
    .from(documentVersions)
    .where(eq(documentVersions.documentId, documentId))
    .orderBy(desc(documentVersions.versionNumber))
    .limit(1);

  const versionId = randomUUID();
  const storagePath = documentStoragePath(input.userId, documentId, versionId, input.fileName);
  await deps.db.insert(documentVersions).values({
    id: versionId,
    documentId,
    userId: input.userId,
    versionNumber: (latest?.n ?? 0) + 1,
    fileName: input.fileName,
    mimeType,
    fileSize: input.buffer.length,
    storagePath,
    status: "processing",
    isActive: false,
  });

  if (deps.queue) {
    try {
      await deps.storage.put(storagePath, input.buffer);
      await deps.queue.enqueue({
        documentId,
        versionId,
        userId: input.userId,
        storagePath,
        fileName: input.fileName,
        mimeType,
      });
    } catch (err) {
      await deps.storage.deletePrefix(storagePath).catch(() => {});
      await markFailed(deps.db, versionId, err);
      throw err;
    }
    return getDocumentDetail(deps.db, input.userId, documentId);
  }

  await activateVersionInline(deps, { id: versionId, documentId, userId: input.userId, storagePath, buffer: input.buffer }, prepared!);
  return getDocumentDetail(deps.db, input.userId, documentId);
}
