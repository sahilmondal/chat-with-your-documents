import { getEnv } from "./config/env.js";
import { createApp } from "./app.js";
import { closeDb, ensureDbReady } from "./db/index.js";

async function main(): Promise<void> {
  const env = getEnv();
  await ensureDbReady();
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`DocLens API listening on http://localhost:${env.PORT}`);
  });
  const shutdown = async () => {
    server.close();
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
