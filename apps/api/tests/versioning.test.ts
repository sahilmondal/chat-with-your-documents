import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "../src/db/index.js";
import { documentChunks, documentVersions } from "../src/db/schema.js";
import {
  ingestNewDocument,
  ingestNewVersion,
  type IngestDeps,
} from "../src/services/ingestion.service.js";
import { hybridSearch } from "../src/services/retrieval.service.js";
import {
  closeTestDb,
  fakeAi,
  fakeVector,
  getTestDb,
  seedUser,
  testStorage,
  truncateAll,
} from "./helpers.js";

describe("atomic document versioning", () => {
  let db: Db;
  let deps: IngestDeps;
  beforeAll(async () => {
    db = await getTestDb();
    deps = { db, ai: fakeAi(), storage: testStorage() };
  });
  afterAll(closeTestDb);
  beforeEach(async () => {
    await truncateAll(db);
    await seedUser(db, "u1");
  });

  const txt = (s: string) => ({
    userId: "u1",
    fileName: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(s),
  });

  it("activates v1, then atomically supersedes it with v2", async () => {
    const v1 = await ingestNewDocument(txt("Version one content about solar panels."), deps);
    expect(v1.activeVersion?.versionNumber).toBe(1);
    expect(v1.activeVersion?.status).toBe("ready");
    expect(v1.activeVersion?.summary).toBe("Test summary");

    const v2 = await ingestNewVersion(txt("Version two content about wind turbines."), v1.document.id, deps);
    expect(v2.versions).toHaveLength(2);
    expect(v2.activeVersion?.versionNumber).toBe(2);
    expect(v2.activeVersion?.isActive).toBe(true);
    expect(v2.versions.find((v) => v.versionNumber === 1)?.isActive).toBe(false);
  });

  it("retrieval returns ONLY active-version chunks", async () => {
    const v1 = await ingestNewDocument(txt("Ancient history of flip phones."), deps);
    await ingestNewVersion(txt("Modern guide to smartphones."), v1.document.id, deps);

    // Count chunks per version directly.
    const v1rows = await db.select().from(documentChunks).where(eq(documentChunks.versionId, v1.activeVersion!.id));
    expect(v1rows.length).toBeGreaterThan(0);

    const { chunks } = await hybridSearch(db, {
      userId: "u1",
      query: "phones",
      // fakeAi embeds chunk i as fakeVector(1000+i); single-chunk docs => fakeVector(1000).
      queryEmbedding: fakeVector(1000),
      limit: 20,
    });
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks.every((c) => c.content.includes("smartphones"))).toBe(true);
    expect(chunks.some((c) => c.content.includes("flip phones"))).toBe(false);
  });

  it("replaceExisting re-upload attaches a new version to the same document", async () => {
    const first = await ingestNewDocument({ ...txt("alpha"), title: "Report" }, deps);
    const second = await ingestNewDocument({ ...txt("beta"), title: "  REPORT ", replaceExisting: true }, deps);
    expect(second.document.id).toBe(first.document.id);
    expect(second.activeVersion?.versionNumber).toBe(2);
  });

  it("keeps the old version active when the new version fails", async () => {
    const v1 = await ingestNewDocument(txt("stable content"), deps);
    const failing = { ...deps, ai: fakeAi({ embedTexts: async () => { throw new Error("AI down"); } }) };
    await expect(ingestNewVersion(txt("broken"), v1.document.id, failing)).rejects.toThrowError(/AI down/);

    const versions = await db.select().from(documentVersions);
    expect(versions).toHaveLength(1); // failed version never persisted (AI runs before any write)
    expect(versions[0]!.isActive).toBe(true);
    expect(versions[0]!.status).toBe("ready");
  });

  it("marks the version failed (old stays active) when storage fails mid-ingest", async () => {
    const v1 = await ingestNewDocument(txt("stable content"), deps);
    vi.spyOn(deps.storage, "put").mockRejectedValueOnce(new Error("disk full"));
    await expect(ingestNewVersion(txt("broken"), v1.document.id, deps)).rejects.toThrowError(/disk full/);

    const versions = await db.select().from(documentVersions);
    expect(versions).toHaveLength(2);
    expect(versions.find((v) => v.versionNumber === 1)).toMatchObject({ isActive: true, status: "ready" });
    expect(versions.find((v) => v.versionNumber === 2)).toMatchObject({ isActive: false, status: "failed" });
  });

  it("rejects empty and unsupported uploads without writing rows", async () => {
    await expect(ingestNewDocument(txt("   "), deps)).rejects.toThrowError(/no extractable text/i);
    await expect(
      ingestNewDocument({ ...txt("x"), fileName: "a.png", mimeType: "image/png" }, deps),
    ).rejects.toThrowError(/unsupported/i);
    expect(await db.select().from(documentVersions)).toHaveLength(0);
  });

  it("404s when versioning another user's document", async () => {
    await seedUser(db, "u2");
    const v1 = await ingestNewDocument(txt("u1 doc"), deps);
    await expect(
      ingestNewVersion({ ...txt("hijack"), userId: "u2" }, v1.document.id, deps),
    ).rejects.toThrowError(/not found/i);
  });
});
