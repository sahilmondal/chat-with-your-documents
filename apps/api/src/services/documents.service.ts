import { and, asc, count, desc, eq } from "drizzle-orm";
import {
  NotFoundError,
  type DocumentChunkPreview,
  type DocumentDetail,
  type DocumentListItem,
  type DocumentVersion,
} from "@repo/common";
import type { StorageProvider } from "@repo/providers/storage";
import type { Db } from "../db/index.js";
import {
  documentChunks,
  documents,
  documentVersions,
  type DocumentRow,
  type DocumentVersionRow,
} from "../db/schema.js";

// Drivers differ (Date vs ISO string); normalize so serialization never crashes.
export const toISO = (d: Date | string): string => (d instanceof Date ? d : new Date(d)).toISOString();

function toVersion(v: DocumentVersionRow): DocumentVersion {
  return {
    id: v.id,
    documentId: v.documentId,
    versionNumber: v.versionNumber,
    fileName: v.fileName,
    mimeType: v.mimeType,
    fileSize: v.fileSize,
    status: v.status ?? "processing",
    isActive: v.isActive ?? false,
    pageCount: v.pageCount ?? 0,
    summary: v.summary,
    keyTopics: v.keyTopics,
    suggestedQuestions: v.suggestedQuestions,
    createdAt: toISO(v.createdAt),
  };
}

export async function listDocuments(db: Db, userId: string): Promise<DocumentListItem[]> {
  const docs = await db
    .select()
    .from(documents)
    .where(eq(documents.userId, userId))
    .orderBy(desc(documents.updatedAt));
  if (docs.length === 0) return [];
  const versions = await db
    .select()
    .from(documentVersions)
    .where(eq(documentVersions.userId, userId))
    .orderBy(asc(documentVersions.versionNumber));
  const byDoc = new Map<string, DocumentVersionRow[]>();
  for (const v of versions) {
    const list = byDoc.get(v.documentId) ?? [];
    list.push(v);
    byDoc.set(v.documentId, list);
  }
  return docs.map((d: DocumentRow) => {
    const list = byDoc.get(d.id) ?? [];
    const active = list.find((v) => v.isActive) ?? null;
    const latest = list[list.length - 1] ?? null;
    return {
      id: d.id,
      title: d.title,
      createdAt: toISO(d.createdAt),
      updatedAt: toISO(d.updatedAt),
      versionCount: list.length,
      activeVersion: active ? toVersion(active) : null,
      latestVersion: latest ? toVersion(latest) : null,
    };
  });
}

export async function getDocumentDetail(db: Db, userId: string, documentId: string): Promise<DocumentDetail> {
  const [doc] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.userId, userId)));
  if (!doc) throw new NotFoundError("Document not found");
  const versions = await db
    .select()
    .from(documentVersions)
    .where(eq(documentVersions.documentId, documentId))
    .orderBy(asc(documentVersions.versionNumber));
  const active = versions.find((v) => v.isActive) ?? null;
  return {
    document: { id: doc.id, title: doc.title, createdAt: toISO(doc.createdAt), updatedAt: toISO(doc.updatedAt) },
    activeVersion: active ? toVersion(active) : null,
    versions: versions.map(toVersion),
  };
}

export async function getVersionChunks(
  db: Db,
  userId: string,
  documentId: string,
  opts: { versionId?: string; page?: number; pageSize?: number },
): Promise<{ chunks: DocumentChunkPreview[]; meta: { page: number; pageSize: number; total: number } }> {
  const detail = await getDocumentDetail(db, userId, documentId);
  const version = opts.versionId
    ? (detail.versions.find((v) => v.id === opts.versionId) ?? null)
    : detail.activeVersion;
  if (!version) throw new NotFoundError(opts.versionId ? "Version not found" : "No active version yet");
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, opts.pageSize ?? 50));
  const where = and(eq(documentChunks.versionId, version.id), eq(documentChunks.userId, userId));
  const countRows = await db.select({ total: count() }).from(documentChunks).where(where);
  const total = Number(countRows[0]?.total ?? 0);
  const rows = await db
    .select()
    .from(documentChunks)
    .where(where)
    .orderBy(asc(documentChunks.chunkIndex))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return {
    chunks: rows.map((c) => ({
      id: c.id,
      chunkIndex: c.chunkIndex,
      content: c.content,
      pageNumber: c.pageNumber,
      sectionTitle: c.sectionTitle,
      chunkType: (c.chunkType ?? "text") as "text" | "table",
      tokenCount: c.tokenCount,
    })),
    meta: { page, pageSize, total },
  };
}

export async function getVersionFile(
  db: Db,
  userId: string,
  documentId: string,
  versionId: string,
): Promise<{ fileName: string; mimeType: string; fileSize: number; storagePath: string }> {
  const [v] = await db
    .select()
    .from(documentVersions)
    .where(
      and(
        eq(documentVersions.id, versionId),
        eq(documentVersions.documentId, documentId),
        eq(documentVersions.userId, userId),
      ),
    );
  if (!v) throw new NotFoundError("Version not found");
  return { fileName: v.fileName, mimeType: v.mimeType, fileSize: v.fileSize, storagePath: v.storagePath };
}

/** Hard-deletes the document row (versions + chunks cascade) and its stored files. */
export async function deleteDocument(
  db: Db,
  storage: StorageProvider,
  userId: string,
  documentId: string,
): Promise<void> {
  const [doc] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.userId, userId)));
  if (!doc) throw new NotFoundError("Document not found");
  await db.delete(documents).where(eq(documents.id, documentId));
  try {
    await storage.deletePrefix(`${userId}/${documentId}`);
  } catch (err) {
    console.warn(`Storage cleanup failed for document ${documentId}:`, err);
  }
}
