import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import {
  defaultIngestDeps,
  processIngestionJob,
  type IngestionJobPayload,
  type IngestionQueue,
} from "../services/ingestion.service.js";

export const INGESTION_QUEUE_NAME = "doclens-ingestion";

function createRedisConnection(redisUrl: string): Redis {
  return new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });
}

let cachedQueue: { url: string; queue: Queue<IngestionJobPayload>; conn: Redis } | null = null;

/** Creates (and caches) a BullMQ queue backed by Redis for document ingestion jobs. */
export function getBullMqIngestionQueue(redisUrl: string): IngestionQueue {
  if (!cachedQueue || cachedQueue.url !== redisUrl) {
    const conn = createRedisConnection(redisUrl);
    const queue = new Queue<IngestionJobPayload>(INGESTION_QUEUE_NAME, {
      connection: conn,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });
    cachedQueue = { url: redisUrl, queue, conn };
  }

  return {
    async enqueue(payload: IngestionJobPayload): Promise<void> {
      await cachedQueue!.queue.add("ingest-version", payload, {
        jobId: `ingest-${payload.versionId}`,
      });
    },
    async close(): Promise<void> {
      await closeIngestionQueue();
    },
  };
}

export async function closeIngestionQueue(): Promise<void> {
  if (!cachedQueue) return;
  const { queue, conn } = cachedQueue;
  cachedQueue = null;
  await queue.close().catch(() => {});
  await conn.quit().catch(() => {});
}

export interface IngestionWorkerHandle {
  close(): Promise<void>;
}

/**
 * Starts a BullMQ worker consuming `doclens-ingestion` jobs.
 * Safe to run inside the API process (single-container) or standalone via `src/worker.ts`.
 */
export function startIngestionWorker(redisUrl: string, concurrency = 2): IngestionWorkerHandle {
  const conn = createRedisConnection(redisUrl);
  const worker = new Worker<IngestionJobPayload>(
    INGESTION_QUEUE_NAME,
    async (job) => {
      await processIngestionJob(job.data, defaultIngestDeps());
    },
    {
      connection: conn,
      concurrency,
    },
  );

  worker.on("failed", (job, err) => {
    console.error(`Ingestion job ${job?.id ?? "unknown"} failed:`, err.message);
  });

  return {
    async close(): Promise<void> {
      await worker.close().catch(() => {});
      await conn.quit().catch(() => {});
    },
  };
}
