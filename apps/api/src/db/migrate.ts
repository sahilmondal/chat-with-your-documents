import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { getDbEnv } from "../config/env.js";
import { shouldUsePreparedStatements } from "./index.js";
import * as schema from "./schema.js";

const MIGRATIONS_LOCK_ID = 72839104;
const REQUIRED_EXTENSIONS = ["vector", "pgcrypto"] as const;

export function migrationsFolderPath(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "../../drizzle");
}

async function ensureExtensions(client: postgres.Sql): Promise<void> {
  for (const ext of REQUIRED_EXTENSIONS) {
    try {
      await client.unsafe(`CREATE EXTENSION IF NOT EXISTS ${ext}`);
    } catch (err) {
      // Restricted managed Postgres roles (e.g., Supabase) may already have extensions enabled.
      const rows = await client`SELECT 1 FROM pg_extension WHERE extname = ${ext}`;
      if (rows.length > 0) continue;
      throw err;
    }
  }
}

/**
 * Ensures required extensions exist and applies pending Drizzle SQL migrations.
 * Uses a single dedicated connection (`max: 1`) and a session advisory lock on
 * direct/session connections so concurrent replicas never race startup DDL.
 */
export async function runMigrations(): Promise<void> {
  const env = getDbEnv();
  const prepare = shouldUsePreparedStatements(env.DATABASE_URL, env.DB_PREPARE);
  const client = postgres(env.DATABASE_URL, { max: 1, prepare });
  const db = drizzle(client, { schema });

  try {
    await ensureExtensions(client);
    // Transaction poolers (e.g., Supabase :6543) do not support session-level advisory locks.
    const canUseAdvisoryLock = prepare;
    if (canUseAdvisoryLock) {
      await client`SELECT pg_advisory_lock(${MIGRATIONS_LOCK_ID})`;
    }
    try {
      await migrate(db, { migrationsFolder: migrationsFolderPath() });
    } finally {
      if (canUseAdvisoryLock) {
        await client`SELECT pg_advisory_unlock(${MIGRATIONS_LOCK_ID})`.catch(() => {});
      }
    }
  } finally {
    await client.end({ timeout: 5 }).catch(() => {});
  }
}

const isEntrypoint =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  runMigrations()
    .then(() => {
      console.log("Database migrations applied successfully.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Database migration failed:", err);
      process.exit(1);
    });
}
