import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import mammoth from "mammoth";
import { GlobalWorkerOptions, getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { TextItem } from "pdfjs-dist/types/src/display/api.js";
import { BadRequestError } from "@repo/common";

export interface ParsedBlock {
  type: "heading" | "text" | "table";
  text: string;
  sectionTitle: string | null;
}

export interface ParsedPage {
  pageNumber: number;
  blocks: ParsedBlock[];
}

export interface ParsedDocument {
  pages: ParsedPage[];
  pageCount: number;
}

/** Max vertical drift (px) for words on the same visual row. */
const ROW_Y_TOLERANCE = 3;
/** A line is a heading when its font is this much larger than the page median. */
const HEADING_SIZE_RATIO = 1.4;

const require = createRequire(import.meta.url);
GlobalWorkerOptions.workerSrc = pathToFileURL(
  require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs"),
).href;

export async function parseDocument(buffer: Buffer, mimeType: string, fileName: string): Promise<ParsedDocument> {
  switch (mimeType) {
    case "application/pdf":
      return parsePdf(buffer);
    case "text/csv":
      return parseCsv(buffer.toString("utf-8"));
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return parseDocx(buffer);
    case "text/markdown":
      return parseMarkdown(buffer.toString("utf-8"));
    case "text/plain":
      return parseText(buffer.toString("utf-8"));
    default:
      throw new BadRequestError(`Unsupported file type: ${mimeType} (${fileName})`);
  }
}

// ---------------------------------------------------------------------------
// PDF (coordinate-aware, table-preserving)
// ---------------------------------------------------------------------------

interface PdfWord {
  text: string;
  x: number;
  y: number;
  w: number;
  size: number;
}

function isTextItem(item: object): item is TextItem {
  return "str" in item;
}

async function parsePdf(buffer: Buffer): Promise<ParsedDocument> {
  let doc;
  try {
    doc = await getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  } catch {
    throw new BadRequestError("Could not read PDF file (corrupt or password-protected?)");
  }
  try {
    const pages: ParsedPage[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      // pdf.js v4 types TextContent.items as TextItem[]; TextMarkedContent lacks `str`.
      // Whitespace-only items are synthetic gap fillers (enhanceTextSelection): drop them
      // so column-gap detection sees the real gaps.
      const words = content.items.filter(isTextItem).flatMap((item) => {
        if (!item.str || !item.str.trim()) return [];
        return [{ text: item.str, x: item.transform[4] ?? 0, y: item.transform[5] ?? 0, w: item.width, size: Math.abs(item.transform[0] ?? 0) }];
      });
      pages.push({ pageNumber: n, blocks: rowsToBlocks(clusterRows(words)) });
    }
    return finish({ pages, pageCount: doc.numPages });
  } finally {
    await doc.destroy();
  }
}

function clusterRows(words: PdfWord[]): PdfWord[][] {
  // pdf.js item coordinates are in PDF user space (y grows upward): top row first.
  const sorted = [...words].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: PdfWord[][] = [];
  for (const w of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(w.y - (last[0]?.y ?? w.y)) <= ROW_Y_TOLERANCE) last.push(w);
    else rows.push([w]);
  }
  return rows;
}

function splitCells(row: PdfWord[]): { cells: string[]; size: number } {
  const sorted = [...row].sort((a, b) => a.x - b.x);
  const totalChars = sorted.reduce((n, w) => n + w.text.length, 0) || 1;
  const avgChar = sorted.reduce((n, w) => n + w.w, 0) / totalChars || 5;
  const gapThreshold = Math.max(10, avgChar * 2);

  const cells: string[][] = [[]];
  const gaps: number[][] = [[]];
  for (let i = 0; i < sorted.length; i++) {
    const w = sorted[i]!;
    if (i > 0) {
      const prev = sorted[i - 1]!;
      const gap = w.x - (prev.x + prev.w);
      if (gap > gapThreshold) {
        cells.push([]);
        gaps.push([]);
      } else {
        gaps[gaps.length - 1]!.push(gap);
      }
    }
    cells[cells.length - 1]!.push(w.text);
  }
  const texts = cells.map((words, ci) => {
    const gs = gaps[ci]!;
    let out = words[0] ?? "";
    for (let i = 1; i < words.length; i++) {
      out += (gs[i - 1] ?? 0) < avgChar * 0.5 ? "" : " ";
      out += words[i];
    }
    return out.replace(/\s+/g, " ").trim();
  });
  const sizes = sorted.map((w) => w.size).filter((s) => s > 0).sort((a, b) => a - b);
  return { cells: texts, size: sizes[Math.floor(sizes.length / 2)] ?? 0 };
}

function escapeCell(cell: string): string {
  return cell.replace(/\|/g, "\\|").trim();
}

function toMarkdownTable(rows: string[][]): string {
  const width = Math.max(...rows.map((r) => r.length));
  const padded = rows.map((r) => [...r, ...Array<string>(width - r.length).fill("")].map(escapeCell));
  const [header, ...body] = padded;
  const lines = [`| ${header!.join(" | ")} |`, `| ${header!.map(() => "---").join(" | ")} |`];
  for (const row of body) lines.push(`| ${row.join(" | ")} |`);
  return lines.join("\n");
}

function rowsToBlocks(rows: PdfWord[][]): ParsedBlock[] {
  const parsed = rows.map(splitCells).filter((r) => r.cells.some((c) => c.length > 0));
  if (parsed.length === 0) return [];
  const sizes = parsed.map((r) => r.size).filter((s) => s > 0).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)] || 10;

  const blocks: ParsedBlock[] = [];
  let sectionTitle: string | null = null;
  let i = 0;
  while (i < parsed.length) {
    const row = parsed[i]!;
    if (row.cells.length === 1 && row.size >= median * HEADING_SIZE_RATIO && row.cells[0]!.length <= 140) {
      sectionTitle = row.cells[0]!;
      blocks.push({ type: "heading", text: row.cells[0]!, sectionTitle });
      i++;
      continue;
    }
    if (row.cells.length >= 2) {
      const run: string[][] = [row.cells];
      while (i + run.length < parsed.length && parsed[i + run.length]!.cells.length >= 2) {
        run.push(parsed[i + run.length]!.cells);
      }
      if (run.length >= 2) {
        blocks.push({ type: "table", text: toMarkdownTable(run), sectionTitle });
      } else {
        blocks.push({ type: "text", text: run[0]!.join(" | "), sectionTitle });
      }
      i += run.length;
      continue;
    }
    blocks.push({ type: "text", text: row.cells.join(" "), sectionTitle });
    i++;
  }
  return blocks;
}

// ---------------------------------------------------------------------------
// CSV / DOCX / Markdown / plain text
// ---------------------------------------------------------------------------

function parseCsv(text: string): ParsedDocument {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);

  if (rows.length === 0) throw new BadRequestError("CSV file is empty");
  return {
    pages: [{ pageNumber: 1, blocks: [{ type: "table", text: toMarkdownTable(rows), sectionTitle: null }] }],
    pageCount: 1,
  };
}

async function parseDocx(buffer: Buffer): Promise<ParsedDocument> {
  let value: string;
  try {
    ({ value } = await mammoth.extractRawText({ buffer }));
  } catch {
    throw new BadRequestError("Could not read DOCX file");
  }
  const blocks = value
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((text): ParsedBlock => ({ type: "text", text, sectionTitle: null }));
  return finish({ pages: [{ pageNumber: 1, blocks }], pageCount: 1 });
}

function parseMarkdown(text: string): ParsedDocument {
  const blocks: ParsedBlock[] = [];
  let sectionTitle: string | null = null;
  let para: string[] = [];
  let table: string[] = [];
  const flushPara = () => {
    const text = para.join(" ").trim();
    if (text) blocks.push({ type: "text", text, sectionTitle });
    para = [];
  };
  const flushTable = () => {
    if (table.length > 0) blocks.push({ type: "table", text: table.join("\n"), sectionTitle });
    table = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      flushPara();
      flushTable();
      sectionTitle = heading[2]!.trim();
      blocks.push({ type: "heading", text: sectionTitle, sectionTitle });
    } else if (line.startsWith("|")) {
      flushPara();
      table.push(line);
    } else if (line === "") {
      flushPara();
      flushTable();
    } else {
      flushTable();
      para.push(line);
    }
  }
  flushPara();
  flushTable();
  return finish({ pages: [{ pageNumber: 1, blocks }], pageCount: 1 });
}

function parseText(text: string): ParsedDocument {
  const blocks = text
    .split(/\n{2,}|\r?\n\r?\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((t): ParsedBlock => ({ type: "text", text: t, sectionTitle: null }));
  return finish({ pages: [{ pageNumber: 1, blocks }], pageCount: 1 });
}

function finish(doc: ParsedDocument): ParsedDocument {
  const hasText = doc.pages.some((p) => p.blocks.some((b) => b.text.trim().length > 0));
  if (!hasText) throw new BadRequestError("No extractable text found in file");
  return doc;
}
