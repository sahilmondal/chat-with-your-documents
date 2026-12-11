import { drizzle } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getDbEnv } from "../config/env.js";
import { runMigrations } from "./migrate.js";
import * as schema from "./schema.js";

export type Db = PostgresJsDatabase<typeof schema>;

let sql: postgres.Sql | null = null;
let db: Db | null = null;

/**
 * Supabase's Transaction Pooler (port 6543 / Supavisor) does not support
 * PostgreSQL prepared statements; direct / session connections (5432) do.
 */
export function shouldUsePreparedStatements(databaseUrl: string, override?: boolean): boolean {
  if (override !== undefined) return override;
  try {
    const parsed = new URL(databaseUrl);
    if (parsed.port === "6543") return false;
    if (parsed.hostname.includes("pooler.supabase.com") && parsed.port !== "5432") return false;
  } catch {
    if (databaseUrl.includes(":6543")) return false;
  }
  return true;
}

/** Lazily creates the postgres.js client + drizzle wrapper (safe to import offline). */
export function getDb(): { db: Db; sql: postgres.Sql } {
  if (!db || !sql) {
    const env = getDbEnv();
    const prepare = shouldUsePreparedStatements(env.DATABASE_URL, env.DB_PREPARE);
    // Single-connection pool isn't used; drizzle migrator + advisory lock reuse this pool cleanly.
    sql = postgres(env.DATABASE_URL, { max: 10, prepare });
    db = drizzle(sql, { schema });
  }
  return { db, sql };
}

/** Ensures extensions and runs pending Drizzle SQL migrations on backend startup. */
export async function ensureDbReady(): Promise<void> {
  if (!getDbEnv().AUTO_MIGRATE) return;
  await runMigrations();
}

export async function checkDb(): Promise<boolean> {
  try {
    const { sql: client } = getDb();
    await client`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

/** For tests and graceful shutdown. */
export async function closeDb(): Promise<void> {
  if (sql) await sql.end({ timeout: 5 });
  sql = null;
  db = null;
}
