import { CHUNKING } from "@repo/common";
import type { ParsedBlock, ParsedPage } from "./parser.service.js";

export interface DocChunk {
  content: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  chunkType: "text" | "table";
  tokenCount: number;
}

export interface ChunkerOptions {
  maxTokens?: number;
  overlapTokens?: number;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / CHUNKING.charsPerToken));
}

function splitLongText(text: string, maxTokens: number, overlapTokens: number): string[] {
  const maxChars = maxTokens * CHUNKING.charsPerToken;
  const overlapChars = Math.min(overlapTokens * CHUNKING.charsPerToken, Math.floor(maxChars / 2));
  if (text.length <= maxChars) return [text];
  const parts: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + maxChars, text.length);
    if (end < text.length) {
      const boundary = Math.max(text.lastIndexOf(". ", end), text.lastIndexOf("\n", end));
      if (boundary > start + maxChars / 2) end = boundary + 1;
    }
    parts.push(text.slice(start, end).trim());
    if (end >= text.length) break;
    start = Math.max(start + 1, end - overlapChars);
  }
  return parts.filter(Boolean);
}

/** Splits an oversized Markdown table row-wise, repeating header + separator in each part. */
function splitTable(text: string, maxTokens: number): string[] {
  if (estimateTokens(text) <= maxTokens) return [text];
  const [header = "", separator = "", ...rows] = text.split("\n");
  const head = `${header}\n${separator}`;
  const parts: string[] = [];
  let current = head;
  for (const row of rows) {
    if (!row.trim()) continue;
    if (estimateTokens(`${current}\n${row}`) > maxTokens && current !== head) {
      parts.push(current);
      current = head;
    }
    current = `${current}\n${row}`;
    if (estimateTokens(current) > maxTokens) {
      // A single row exceeds the budget: keep it whole rather than corrupting the table.
      parts.push(current);
      current = head;
    }
  }
  if (current !== head) parts.push(current);
  return parts.length > 0 ? parts : [text];
}

const formatBlock = (b: ParsedBlock): string => (b.type === "heading" ? `## ${b.text}` : b.text);

/**
 * Trailing blocks within the overlap budget. Falls back to the last block (when
 * pending holds more than one) so overlap never silently disappears; always a
 * strict subset of pending, so the pack loop always makes progress.
 */
function overlapCarry(pending: ParsedBlock[], overlapTokens: number): ParsedBlock[] {
  const carry: ParsedBlock[] = [];
  let budget = 0;
  for (let i = pending.length - 1; i >= 0; i--) {
    const tokens = estimateTokens(pending[i]!.text);
    if (budget + tokens > overlapTokens) break;
    carry.unshift(pending[i]!);
    budget += tokens;
  }
  if (carry.length === 0 && pending.length > 1) return [pending[pending.length - 1]!];
  return carry;
}

/**
 * Table-preserving chunker: short tables stay whole, oversized tables split row-wise
 * with repeated headers, text packs greedily with paragraph overlap. Chunks never
 * span pages so citations always point at one page.
 */
export function chunkParsedDocument(pages: ParsedPage[], opts: ChunkerOptions = {}): DocChunk[] {
  const maxTokens = opts.maxTokens ?? CHUNKING.maxTokens;
  const overlapTokens = opts.overlapTokens ?? CHUNKING.overlapTokens;
  const chunks: DocChunk[] = [];

  for (const page of pages) {
    let pending: ParsedBlock[] = [];

    const emit = (blocks: ParsedBlock[]) => {
      if (blocks.length === 0) return;
      const text = blocks.map(formatBlock).join("\n\n");
      const sectionTitle = [...blocks].reverse().find((b) => b.sectionTitle)?.sectionTitle ?? null;
      const parts = estimateTokens(text) <= maxTokens ? [text] : splitLongText(text, maxTokens, overlapTokens);
      for (const part of parts) {
        chunks.push({
          content: part,
          pageNumber: page.pageNumber,
          sectionTitle,
          chunkType: "text",
          tokenCount: estimateTokens(part),
        });
      }
    };

    for (const block of page.blocks) {
      if (block.type === "table") {
        emit(pending);
        pending = [];
        for (const part of splitTable(block.text, maxTokens)) {
          chunks.push({
            content: part,
            pageNumber: page.pageNumber,
            sectionTitle: block.sectionTitle,
            chunkType: "table",
            tokenCount: estimateTokens(part),
          });
        }
        continue;
      }
      const trial = [...pending, block].map(formatBlock).join("\n\n");
      if (pending.length > 0 && estimateTokens(trial) > maxTokens) {
        emit(pending);
        pending = overlapCarry(pending, overlapTokens);
      }
      pending.push(block);
    }
    emit(pending);
  }

  return chunks;
}
