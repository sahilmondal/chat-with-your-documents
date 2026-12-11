import { drizzle } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "../config/env.js";
import { BOOTSTRAP_SQL } from "./bootstrap.js";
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
    const env = getEnv();
    const prepare = shouldUsePreparedStatements(env.DATABASE_URL, env.DB_PREPARE);
    sql = postgres(env.DATABASE_URL, { max: 10, prepare });
    db = drizzle(sql, { schema });
  }
  return { db, sql };
}

/** Runs idempotent DDL: extension, tables, HNSW + GIN indexes. */
export async function ensureDbReady(): Promise<void> {
  const { sql: client } = getDb();
  for (const stmt of BOOTSTRAP_SQL) {
    try {
      await client.unsafe(stmt);
    } catch (err) {
      // Managed Postgres (e.g., restricted Supabase roles) may have vector/pgcrypto pre-enabled.
      const extMatch = /CREATE EXTENSION IF NOT EXISTS (\w+)/i.exec(stmt);
      if (extMatch) {
        const existing = await client`SELECT 1 FROM pg_extension WHERE extname = ${extMatch[1]!}`;
        if (existing.length > 0) continue;
      }
      throw err;
    }
  }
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
