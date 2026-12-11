import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "drizzle-kit";

if (typeof process.loadEnvFile === "function") {
  for (const p of [".env", resolve("../../.env")]) {
    if (existsSync(p)) {
      try {
        process.loadEnvFile(p);
      } catch {}
    }
  }
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://doclens:doclens@localhost:5432/doclens",
  },
});
