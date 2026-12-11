import { getEnv } from "./config/env.js";
import { createApp } from "./app.js";
import { closeDb, ensureDbReady } from "./db/index.js";
import { closeIngestionQueue, startIngestionWorker, type IngestionWorkerHandle } from "./queue/ingestion.queue.js";

async function main(): Promise<void> {
  const env = getEnv();
  await ensureDbReady();

  let worker: IngestionWorkerHandle | null = null;
  if (env.REDIS_URL && env.RUN_WORKER) {
    worker = startIngestionWorker(env.REDIS_URL);
    console.log("DocLens BullMQ ingestion worker started");
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`DocLens API listening on http://localhost:${env.PORT}`);
  });
  const shutdown = async () => {
    server.close();
    await worker?.close();
    await closeIngestionQueue();
    await closeDb();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("Failed to start API:", err);
  process.exit(1);
});
