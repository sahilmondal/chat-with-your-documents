import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/db/index.js";
import { shouldUsePreparedStatements } from "../src/db/index.js";
import { listDocuments } from "../src/services/documents.service.js";
import {
  ingestNewDocument,
  ingestNewVersion,
  processIngestionJob,
  type IngestionJobPayload,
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

describe("Supabase pooler compatibility & async BullMQ ingestion flow", () => {
  let db: Db;
  beforeAll(async () => {
    db = await getTestDb();
  });
  afterAll(closeTestDb);
  beforeEach(async () => {
    await truncateAll(db);
    await seedUser(db, "u1");
  });

  it("disables prepared statements on Supabase Transaction Pooler (6543) and honors overrides", () => {
    expect(shouldUsePreparedStatements("postgres://user:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres")).toBe(
      false,
    );
    expect(shouldUsePreparedStatements("postgres://user:pass@aws-0-us-east-1.pooler.supabase.com:5432/postgres")).toBe(
      true,
    );
    expect(shouldUsePreparedStatements("postgres://doclens:doclens@localhost:5432/doclens")).toBe(true);
    expect(shouldUsePreparedStatements("postgres://doclens:doclens@localhost:5432/doclens", false)).toBe(false);
    expect(
      shouldUsePreparedStatements("postgres://user:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres", true),
    ).toBe(true);
  });

  it("enqueues v1 and v2 into background queue, preserves active v1 while v2 processes, and activates v2 on job run", async () => {
    const jobs: IngestionJobPayload[] = [];
    const storage = testStorage();
    const ai = fakeAi();
    const deps = {
      db,
      ai,
      storage,
      queue: {
        enqueue: async (job: IngestionJobPayload) => {
          jobs.push(job);
        },
      },
    };

    // 1. Upload v1 -> immediately returns processing state with job queued
    const queuedV1 = await ingestNewDocument(
      {
        userId: "u1",
        fileName: "policy.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("Legacy policy term is 30 days."),
      },
      deps,
    );
    expect(queuedV1.activeVersion).toBeNull();
    expect(queuedV1.versions[0]?.status).toBe("processing");
    expect(jobs).toHaveLength(1);
    expect(await storage.exists(jobs[0]!.storagePath)).toBe(true);

    // Worker processes v1 job
    await processIngestionJob(jobs[0]!, { db, ai, storage });

    const listAfterV1 = await listDocuments(db, "u1");
    expect(listAfterV1[0]?.activeVersion?.versionNumber).toBe(1);
    expect(listAfterV1[0]?.latestVersion?.versionNumber).toBe(1);
    expect(listAfterV1[0]?.activeVersion?.status).toBe("ready");

    // 2. Upload v2 -> v1 remains active while v2 is processing
    const queuedV2 = await ingestNewVersion(
      {
        userId: "u1",
        fileName: "policy-v2.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("Updated policy term is 60 days."),
      },
      queuedV1.document.id,
      deps,
    );
    expect(queuedV2.activeVersion?.versionNumber).toBe(1);
    expect(jobs).toHaveLength(2);

    const listWhileV2Processing = await listDocuments(db, "u1");
    expect(listWhileV2Processing[0]?.activeVersion?.versionNumber).toBe(1);
    expect(listWhileV2Processing[0]?.latestVersion?.versionNumber).toBe(2);
    expect(listWhileV2Processing[0]?.latestVersion?.status).toBe("processing");

    // Retrieval still serves v1 while v2 is processing
    const duringV2 = await hybridSearch(db, {
      userId: "u1",
      query: "policy",
      queryEmbedding: fakeVector(1000),
    });
    expect(duringV2.chunks[0]?.content).toContain("30 days");

    // 3. Worker finishes v2 -> v2 becomes active and supersedes v1
    await processIngestionJob(jobs[1]!, { db, ai, storage });
    const afterV2 = await hybridSearch(db, {
      userId: "u1",
      query: "policy",
      queryEmbedding: fakeVector(1000),
    });
    expect(afterV2.chunks.every((c) => c.content.includes("60 days"))).toBe(true);
    expect(afterV2.chunks.some((c) => c.content.includes("30 days"))).toBe(false);
  });
});
