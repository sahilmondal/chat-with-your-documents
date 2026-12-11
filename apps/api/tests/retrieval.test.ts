import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db/index.js";
import {
  confidenceFor,
  hybridSearch,
  reciprocalRankFusion,
} from "../src/services/retrieval.service.js";
import {
  axisVector,
  closeTestDb,
  fakeVector,
  getTestDb,
  seedDocument,
  seedUser,
  truncateAll,
} from "./helpers.js";

describe("reciprocalRankFusion", () => {
  it("ranks items present in both channels first", () => {
    const fused = reciprocalRankFusion(
      [
        [
          { id: "a", score: 0.9 },
          { id: "b", score: 0.8 },
        ],
        [
          { id: "b", score: 0.7 },
          { id: "c", score: 0.6 },
        ],
      ],
      60,
    );
    expect(fused.get("b")).toBeGreaterThan(fused.get("a")!);
    expect(fused.get("a")).toBeGreaterThan(fused.get("c")!);
  });

  it("prefers better ranks within a single channel", () => {
    const fused = reciprocalRankFusion([[{ id: "x", score: 1 }, { id: "y", score: 1 }]], 60);
    expect(fused.get("x")).toBeGreaterThan(fused.get("y")!);
  });
});

describe("confidenceFor", () => {
  it("maps similarity to bands", () => {
    expect(confidenceFor(0.95)).toBe("high");
    expect(confidenceFor(0.6)).toBe("medium");
    expect(confidenceFor(0.4)).toBe("low");
    expect(confidenceFor(0.1)).toBe("insufficient");
    expect(confidenceFor(null)).toBe("insufficient");
  });
});

describe("hybridSearch (db)", () => {
  let db: Db;
  beforeAll(async () => {
    db = await getTestDb();
  });
  afterAll(closeTestDb);
  beforeEach(async () => {
    await truncateAll(db);
  });

  it("finds an exact vector match with high confidence", async () => {
    await seedUser(db, "u1");
    const { documentId } = await seedDocument(db, {
      userId: "u1",
      chunks: [
        { content: "Completely unrelated filler about gardening tools.", embedding: axisVector(5) },
        { content: "The quarterly revenue reached nine million dollars.", embedding: fakeVector(7) },
      ],
    });
    const { chunks, confidence } = await hybridSearch(db, {
      userId: "u1",
      query: "revenue",
      queryEmbedding: fakeVector(7),
    });
    expect(confidence).toBe("high");
    expect(chunks[0]!.content).toContain("nine million");
    expect(chunks[0]!.documentId).toBe(documentId);
    expect(chunks[0]!.vectorSimilarity).toBeCloseTo(1, 4);
  });

  it("finds keyword-only evidence via full-text search", async () => {
    await seedUser(db, "u1");
    await seedDocument(db, {
      userId: "u1",
      chunks: [{ content: "Supercalifragilistic quarterly results are final.", embedding: axisVector(5) }],
    });
    const { chunks, confidence } = await hybridSearch(db, {
      userId: "u1",
      query: "Supercalifragilistic",
      queryEmbedding: axisVector(9), // orthogonal: no vector signal
    });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.ftsRank).toBeGreaterThan(0);
    expect(confidence).toBe("low");
  });

  it("returns insufficient with no chunks when nothing is relevant", async () => {
    await seedUser(db, "u1");
    await seedDocument(db, {
      userId: "u1",
      chunks: [{ content: "Notes about office plants and watering schedules.", embedding: axisVector(5) }],
    });
    const { chunks, confidence } = await hybridSearch(db, {
      userId: "u1",
      query: "xqzt blorpt wibble quantum zebrasaurus",
      queryEmbedding: axisVector(9),
    });
    expect(chunks).toEqual([]);
    expect(confidence).toBe("insufficient");
  });

  it("excludes inactive versions, failed versions, and other users' chunks", async () => {
    await seedUser(db, "u1");
    await seedUser(db, "u2");
    const v = fakeVector(3);
    const old = await seedDocument(db, {
      userId: "u1",
      title: "Doc",
      versionNumber: 1,
      isActive: false,
      chunks: [{ content: "OLD VERSION MARKER", embedding: v }],
    });
    await seedDocument(db, {
      userId: "u1",
      title: "Doc",
      documentId: old.documentId,
      versionNumber: 2,
      isActive: true,
      status: "processing", // not ready yet
      chunks: [{ content: "PROCESSING MARKER", embedding: v }],
    });
    await seedDocument(db, {
      userId: "u2",
      title: "Other",
      chunks: [{ content: "OTHER USER MARKER", embedding: v }],
    });
    const good = await seedDocument(db, {
      userId: "u1",
      title: "Good",
      chunks: [{ content: "VISIBLE CHUNK", embedding: v }],
    });
    const { chunks } = await hybridSearch(db, { userId: "u1", query: "marker visible", queryEmbedding: v });
    expect(chunks.map((c) => c.content)).toEqual(["VISIBLE CHUNK"]);
    expect(chunks[0]!.documentId).toBe(good.documentId);
  });

  it("honors the documentIds scope filter", async () => {
    await seedUser(db, "u1");
    const v = fakeVector(11);
    const a = await seedDocument(db, { userId: "u1", title: "A", chunks: [{ content: "Scoped content alpha.", embedding: v }] });
    await seedDocument(db, { userId: "u1", title: "B", chunks: [{ content: "Scoped content beta.", embedding: v }] });
    const { chunks } = await hybridSearch(db, {
      userId: "u1",
      query: "scoped content",
      queryEmbedding: v,
      documentIds: [a.documentId],
    });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.documentId).toBe(a.documentId);
  });
});
