import { describe, expect, it } from "vitest";
import { chunkParsedDocument } from "../src/services/chunker.service.js";
import type { ParsedPage } from "../src/services/parser.service.js";

const text = (t: string, sectionTitle: string | null = null) => ({ type: "text" as const, text: t, sectionTitle });
const table = (t: string, sectionTitle: string | null = null) => ({ type: "table" as const, text: t, sectionTitle });
const heading = (t: string) => ({ type: "heading" as const, text: t, sectionTitle: t });

describe("chunkParsedDocument", () => {
  it("keeps short tables intact in a single table chunk", () => {
    const pages: ParsedPage[] = [
      { pageNumber: 4, blocks: [text("Intro."), table("| a | b |\n|---|---|\n| 1 | 2 |", "S1"), text("Outro.")] },
    ];
    const chunks = chunkParsedDocument(pages);
    const tables = chunks.filter((c) => c.chunkType === "table");
    expect(tables).toHaveLength(1);
    expect(tables[0]!.content).toContain("| 1 | 2 |");
    expect(tables[0]!.pageNumber).toBe(4);
    expect(tables[0]!.sectionTitle).toBe("S1");
  });

  it("splits oversized tables row-wise while repeating the header", () => {
    const rows = Array.from({ length: 30 }, (_, i) => `| r${i} | ${"x".repeat(60)} |`);
    const md = ["| h1 | h2 |", "|---|---|", ...rows].join("\n");
    const chunks = chunkParsedDocument([{ pageNumber: 1, blocks: [table(md)] }], { maxTokens: 100 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.chunkType === "table")).toBe(true);
    for (const c of chunks) {
      expect(c.content).toContain("| h1 | h2 |");
      expect(c.content).toContain("|---|---|");
    }
    // No data row lost or duplicated across parts.
    const dataRows = chunks.flatMap((c) => c.content.split("\n").filter((l) => l.startsWith("| r")));
    expect(dataRows).toHaveLength(30);
  });

  it("never lets chunks span pages", () => {
    const pages: ParsedPage[] = [
      { pageNumber: 1, blocks: [text("p1a"), text("p1b")] },
      { pageNumber: 2, blocks: [text("p2a")] },
    ];
    const chunks = chunkParsedDocument(pages);
    expect(chunks.map((c) => c.pageNumber)).toEqual([1, 2]);
    expect(chunks[0]!.content).not.toContain("p2a");
  });

  it("packs text greedily with overlap and preserves section titles", () => {
    const paras = Array.from({ length: 10 }, (_, i) => text(`para${i} ${"w ".repeat(120)}`, i < 5 ? "A" : "B"));
    const chunks = chunkParsedDocument([{ pageNumber: 1, blocks: paras }], { maxTokens: 200, overlapTokens: 60 });
    expect(chunks.length).toBeGreaterThan(1);
    // Overlap: some paragraph appears in two consecutive chunks.
    const overlap = chunks.slice(1).some((c, i) => {
      const prevWords = new Set(chunks[i]!.content.split(/\s+/));
      return c.content.split(/\s+/).some((w) => prevWords.has(w) && w.startsWith("para"));
    });
    expect(overlap).toBe(true);
    expect(chunks[0]!.sectionTitle).toBe("A");
    expect(chunks[chunks.length - 1]!.sectionTitle).toBe("B");
  });

  it("carries headings into chunk context", () => {
    const chunks = chunkParsedDocument([
      { pageNumber: 1, blocks: [heading("Revenue"), text("Numbers go up.")] },
    ]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.content).toContain("## Revenue");
    expect(chunks[0]!.sectionTitle).toBe("Revenue");
  });

  it("hard-splits a single giant paragraph without hanging", () => {
    const giant = `Start. ${"lorem ipsum dolor sit amet ".repeat(500)} End.`;
    const chunks = chunkParsedDocument([{ pageNumber: 1, blocks: [text(giant)] }], { maxTokens: 100, overlapTokens: 20 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]!.content).toContain("Start.");
    expect(chunks.every((c) => c.tokenCount <= 100)).toBe(true);
  });
});
