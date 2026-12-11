import { describe, expect, it } from "vitest";
import { Document, Packer, Paragraph } from "docx";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { parseDocument } from "../src/services/parser.service.js";

async function makePdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 800]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  page.drawText("Quarterly Report", { x: 50, y: 750, size: 24, font: bold });
  page.drawText("Revenue grew significantly this quarter across all regions.", { x: 50, y: 720, size: 12, font });
  const rows = [
    ["Region", "Q2", "Q3"],
    ["North", "100", "150"],
    ["South", "200", "260"],
  ];
  rows.forEach((cells, r) =>
    cells.forEach((cell, c) =>
      page.drawText(cell, { x: [50, 250, 400][c]!, y: 680 - r * 20, size: 12, font }),
    ),
  );
  page.drawText("The southern region outperformed expectations.", { x: 50, y: 600, size: 12, font });
  const page2 = doc.addPage([600, 800]);
  page2.drawText("Appendix notes live on page two.", { x: 50, y: 750, size: 12, font });
  return Buffer.from(await doc.save());
}

describe("parseDocument", () => {
  it("reconstructs PDF tables from coordinates and preserves page numbers", async () => {
    const parsed = await parseDocument(await makePdf(), "application/pdf", "report.pdf");
    expect(parsed.pageCount).toBe(2);
    expect(parsed.pages.map((p) => p.pageNumber)).toEqual([1, 2]);

    const [p1, p2] = parsed.pages;
    const heading = p1!.blocks.find((b) => b.type === "heading");
    expect(heading?.text).toBe("Quarterly Report");

    const table = p1!.blocks.find((b) => b.type === "table");
    expect(table?.text).toContain("| Region | Q2 | Q3 |");
    expect(table?.text).toContain("| North | 100 | 150 |");
    expect(table?.text).toContain("| South | 200 | 260 |");

    const intro = p1!.blocks.find((b) => b.type === "text");
    expect(intro?.sectionTitle).toBe("Quarterly Report");
    expect(p2!.blocks[0]?.text).toContain("page two");
  });

  it("tracks section titles after PDF headings", async () => {
    const parsed = await parseDocument(await makePdf(), "application/pdf", "report.pdf");
    const table = parsed.pages[0]!.blocks.find((b) => b.type === "table");
    expect(table?.sectionTitle).toBe("Quarterly Report");
  });

  it("rejects corrupt PDFs with a 400-class error", async () => {
    await expect(parseDocument(Buffer.from("not a pdf"), "application/pdf", "x.pdf")).rejects.toThrowError(
      /could not read pdf/i,
    );
  });

  it("converts CSV (quotes, commas, blank lines) into a Markdown table", async () => {
    const csv = 'name,note\n"doe, jane","line one\nline two"\n\nbob,plain\n';
    const parsed = await parseDocument(Buffer.from(csv), "text/csv", "a.csv");
    expect(parsed.pageCount).toBe(1);
    expect(parsed.pages[0]!.blocks).toHaveLength(1);
    const table = parsed.pages[0]!.blocks[0]!;
    expect(table.type).toBe("table");
    expect(table.text).toContain("| name | note |");
    expect(table.text).toContain("doe, jane");
  });

  it("rejects empty CSV", async () => {
    await expect(parseDocument(Buffer.from("\n\n"), "text/csv", "a.csv")).rejects.toThrowError(/empty/i);
  });

  it("extracts DOCX paragraphs", async () => {
    const buf = await Packer.toBuffer(
      new Document({ sections: [{ children: [new Paragraph("First paragraph."), new Paragraph("Second paragraph.")] }] }),
    );
    const parsed = await parseDocument(Buffer.from(buf), "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "a.docx");
    expect(parsed.pages[0]!.blocks.map((b) => b.text)).toEqual(["First paragraph.", "Second paragraph."]);
  });

  it("parses Markdown headings, tables, and sections", async () => {
    const md = `# Title\n\nIntro paragraph.\n\n## Revenue\n\n| q | rev |\n|---|---|\n| 1 | 5 |\n\nClosing.`;
    const parsed = await parseDocument(Buffer.from(md), "text/markdown", "a.md");
    const blocks = parsed.pages[0]!.blocks;
    expect(blocks.filter((b) => b.type === "heading").map((b) => b.text)).toEqual(["Title", "Revenue"]);
    expect(blocks.find((b) => b.type === "table")?.sectionTitle).toBe("Revenue");
    expect(blocks.find((b) => b.text === "Closing.")?.sectionTitle).toBe("Revenue");
  });

  it("parses plain text into paragraphs", async () => {
    const parsed = await parseDocument(Buffer.from("one\n\ntwo"), "text/plain", "a.txt");
    expect(parsed.pages[0]!.blocks.map((b) => b.text)).toEqual(["one", "two"]);
  });

  it("rejects unsupported MIME types and empty files", async () => {
    await expect(parseDocument(Buffer.from("x"), "image/png", "a.png")).rejects.toThrowError(/unsupported/i);
    await expect(parseDocument(Buffer.from("   \n  "), "text/plain", "a.txt")).rejects.toThrowError(/no extractable text/i);
  });
});
