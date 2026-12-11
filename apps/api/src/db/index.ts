import { drizzle } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "../config/env.js";
import { BOOTSTRAP_SQL } from "./bootstrap.js";
import * as schema from "./schema.js";

export type Db = PostgresJsDatabase<typeof schema>;

let sql: postgres.Sql | null = null;
let db: Db | null = null;

/** Lazily creates the postgres.js client + drizzle wrapper (safe to import offline). */
export function getDb(): { db: Db; sql: postgres.Sql } {
  if (!db || !sql) {
    sql = postgres(getEnv().DATABASE_URL, { max: 10 });
    db = drizzle(sql, { schema });
  }
  return { db, sql };
}

/** Runs idempotent DDL: extension, tables, HNSW + GIN indexes. */
export async function ensureDbReady(): Promise<void> {
  const { sql: client } = getDb();
  for (const stmt of BOOTSTRAP_SQL) {
    await client.unsafe(stmt);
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
