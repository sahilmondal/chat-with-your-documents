import { getEnv } from "./config/env.js";
import { closeDb, ensureDbReady } from "./db/index.js";
import { startIngestionWorker } from "./queue/ingestion.queue.js";

async function main(): Promise<void> {
  const env = getEnv();
  if (!env.REDIS_URL) {
    throw new Error("REDIS_URL is required to run the standalone worker");
  }
  await ensureDbReady();
  const worker = startIngestionWorker(env.REDIS_URL);
  console.log("DocLens standalone BullMQ worker listening for ingestion jobs");

  const shutdown = async () => {
    await worker.close();
    await closeDb();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("Worker failed to start:", err);
  process.exit(1);
});
