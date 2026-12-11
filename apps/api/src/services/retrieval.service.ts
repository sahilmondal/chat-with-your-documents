import { sql, type SQL } from "drizzle-orm";
import { toSql } from "pgvector/utils";
import { RELEVANCE, type ConfidenceLevel } from "@repo/common";
import type { Db } from "../db/index.js";

export interface RetrievalChunk {
  id: string;
  documentId: string;
  versionId: string;
  chunkIndex: number;
  content: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  chunkType: string;
  vectorSimilarity: number | null;
  ftsRank: number | null;
  fusedScore: number;
}

export interface HybridSearchInput {
  userId: string;
  query: string;
  queryEmbedding: number[];
  documentIds?: string[] | null;
  limit?: number;
}

interface ChannelHit {
  id: string;
  score: number;
}

/** Reciprocal rank fusion over per-channel ranked hits (higher fused score = better). */
export function reciprocalRankFusion(channels: ChannelHit[][], k: number = RELEVANCE.rrfK): Map<string, number> {
  const fused = new Map<string, number>();
  for (const hits of channels) {
    hits.forEach((hit, rank) => {
      fused.set(hit.id, (fused.get(hit.id) ?? 0) + 1 / (k + rank + 1));
    });
  }
  return fused;
}

export function confidenceFor(topSimilarity: number | null): ConfidenceLevel {
  if (topSimilarity == null) return "insufficient";
  if (topSimilarity >= RELEVANCE.highConfidenceMin) return "high";
  if (topSimilarity >= RELEVANCE.mediumConfidenceMin) return "medium";
  if (topSimilarity >= RELEVANCE.minVectorSimilarity) return "low";
  return "insufficient";
}

interface ChunkRow {
  id: string;
  document_id: string;
  version_id: string;
  chunk_index: number;
  content: string;
  page_number: number | null;
  section_title: string | null;
  chunk_type: string;
  vector_similarity: number | string | null;
  fts_rank: number | string | null;
}

const num = (v: number | string | null): number | null =>
  v == null ? null : typeof v === "number" ? v : Number(v);

// postgres.js returns row arrays from execute(); PGlite returns { rows }.
async function execRows<T>(db: Db, query: SQL): Promise<T[]> {
  const res = (await db.execute(query)) as unknown as T[] | { rows: T[] };
  return Array.isArray(res) ? res : res.rows;
}

/**
 * Hybrid search over the caller's ACTIVE + READY versions only: pgvector cosine
 * similarity fused with Postgres full-text rank via RRF, then relevance-gated.
 * Returns no chunks with `insufficient` confidence when nothing supports an answer.
 */
export async function hybridSearch(
  db: Db,
  input: HybridSearchInput,
): Promise<{ chunks: RetrievalChunk[]; confidence: ConfidenceLevel }> {
  const limit = input.limit ?? RELEVANCE.topK;
  const perChannel = Math.max(RELEVANCE.perChannelLimit, limit);
  const embedding = toSql(input.queryEmbedding);
  // One bind param per id (drivers serialize JS arrays inconsistently).
  const docIds = input.documentIds ?? [];
  const docFilter =
    docIds.length > 0
      ? sql`AND dc.document_id IN (${sql.join(
          docIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`
      : sql``;

  const vectorRows = await execRows<ChunkRow>(db, sql`
    SELECT dc.id, dc.document_id, dc.version_id, dc.chunk_index, dc.content,
           dc.page_number, dc.section_title, dc.chunk_type,
           1 - (dc.embedding <=> ${embedding}::vector) AS vector_similarity,
           NULL::float AS fts_rank
    FROM document_chunks dc
    JOIN document_versions dv ON dv.id = dc.version_id
    WHERE dc.user_id = ${input.userId}
      AND dv.is_active = true AND dv.status = 'ready'
      ${docFilter}
    ORDER BY dc.embedding <=> ${embedding}::vector ASC
    LIMIT ${perChannel}
  `);

  const ftsRows = await execRows<ChunkRow>(db, sql`
    SELECT dc.id, dc.document_id, dc.version_id, dc.chunk_index, dc.content,
           dc.page_number, dc.section_title, dc.chunk_type,
           NULL::float AS vector_similarity,
           ts_rank(dc.content_tsv, plainto_tsquery('english', ${input.query})) AS fts_rank
    FROM document_chunks dc
    JOIN document_versions dv ON dv.id = dc.version_id
    WHERE dc.user_id = ${input.userId}
      AND dv.is_active = true AND dv.status = 'ready'
      AND dc.content_tsv @@ plainto_tsquery('english', ${input.query})
      ${docFilter}
    ORDER BY fts_rank DESC
    LIMIT ${perChannel}
  `);

  const byId = new Map<string, ChunkRow>();
  for (const row of [...vectorRows, ...ftsRows]) {
    const prev = byId.get(row.id);
    if (!prev) byId.set(row.id, row);
    else {
      byId.set(row.id, {
        ...prev,
        vector_similarity: prev.vector_similarity ?? row.vector_similarity,
        fts_rank: prev.fts_rank ?? row.fts_rank,
      });
    }
  }

  const fused = reciprocalRankFusion([
    vectorRows.map((r) => ({ id: r.id, score: num(r.vector_similarity) ?? 0 })),
    ftsRows.map((r) => ({ id: r.id, score: num(r.fts_rank) ?? 0 })),
  ]);

  const ranked: RetrievalChunk[] = [...byId.values()]
    .map((r) => ({
      id: r.id,
      documentId: r.document_id,
      versionId: r.version_id,
      chunkIndex: r.chunk_index,
      content: r.content,
      pageNumber: r.page_number,
      sectionTitle: r.section_title,
      chunkType: r.chunk_type,
      vectorSimilarity: num(r.vector_similarity),
      ftsRank: num(r.fts_rank),
      fusedScore: fused.get(r.id) ?? 0,
    }))
    .filter(
      (c) =>
        (c.vectorSimilarity != null && c.vectorSimilarity >= RELEVANCE.minVectorSimilarity) ||
        (c.ftsRank != null && c.ftsRank >= RELEVANCE.minFtsRank),
    )
    .sort((a, b) => b.fusedScore - a.fusedScore)
    .slice(0, limit);

  if (ranked.length === 0) return { chunks: [], confidence: "insufficient" };
  const top = ranked[0]!;
  const confidence =
    top.vectorSimilarity != null && top.vectorSimilarity >= RELEVANCE.minVectorSimilarity
      ? confidenceFor(top.vectorSimilarity)
      : "low"; // kept by keyword evidence only
  return { chunks: ranked, confidence };
}
