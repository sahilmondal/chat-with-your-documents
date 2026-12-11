# Local Development Guide

This guide walks through running **DocLens** (`apps/api` + `apps/web` + PostgreSQL with `pgvector` + Redis BullMQ queue) locally.

---

## 1. Prerequisites

- **Bun** `>= 1.4.5`
- **Node.js** `>= 24`
- **PostgreSQL 16+ with `pgvector`** — via Docker (`docker compose up postgres -d`), a local Postgres installation, or a Supabase project.
- **Redis** (recommended) — via Docker (`docker compose up redis -d`) or any Redis-compatible URL for BullMQ background ingestion. Leave `REDIS_URL` blank to fall back to inline processing without Redis.
- **Google AI Studio API Key** (free tier works): [aistudio.google.com/apikey](https://aistudio.google.com/apikey)
- **Optional — Cloudflare R2 / S3 / Supabase Storage**: Leave S3 variables blank to automatically fall back to local disk at `UPLOAD_DIR=./uploads`.

---

## 2. Clone & Install Dependencies

```sh
git clone https://github.com/sahilmondal/chat-with-your-documents.git
cd chat-with-your-documents
bun install
```

Build the shared workspace packages (`@repo/common`, `@repo/providers`, `@repo/ui-clients`):

```sh
bun run build --filter=@repo/common --filter=@repo/providers --filter=@repo/ui-clients
```

---

## 3. Start PostgreSQL (`pgvector`) & Redis

Start the bundled Postgres + Redis containers:

```sh
docker compose up postgres redis -d
```

On API startup, `apps/api/src/db/migrate.ts` automatically ensures `vector` + `pgcrypto` extensions exist and applies pending Drizzle SQL migrations in `apps/api/drizzle/` (when `AUTO_MIGRATE=true`, the default).

### Database & Drizzle Scripts (Root)

| Script | Purpose |
|---|---|
| `bun run db:generate` | Generate versioned SQL migration files in `apps/api/drizzle/` after editing `apps/api/src/db/schema.ts`. |
| `bun run db:migrate` | Apply pending SQL migrations manually (also runs automatically on API/worker boot). |
| `bun run db:push` | Push schema directly to Postgres without creating migration files (rapid local prototyping only). |
| `bun run db:check` | Verify `apps/api/drizzle/` migration snapshots match `schema.ts`. |
| `bun run db:studio` | Open Drizzle Studio in your browser to inspect tables and rows. |

---

## 4. Configure Environment Variables

### Backend (`apps/api/.env`)
```sh
cp apps/api/.env.example apps/api/.env
```
Required minimum:
- `DATABASE_URL` — e.g. `postgres://doclens:doclens@localhost:5432/doclens` (or a Supabase Postgres URI)
- `BETTER_AUTH_SECRET` — random string >= 32 chars (e.g. `openssl rand -base64 48`)
- `GOOGLE_GENERATIVE_AI_API_KEY` — your Gemini AI Studio API key

Optional / configurable:
- **Background Queue (`REDIS_URL`)**:
  - With Redis running (`REDIS_URL=redis://localhost:6379`), uploads return immediately (`status: "processing"`) and are indexed in the background by BullMQ. By default `RUN_WORKER=true` runs the worker inside the API dev process; set `RUN_WORKER=false` and run `bun run --filter api worker` in a second terminal to test separate API + worker processes.
  - Omit `REDIS_URL` to process uploads inline without Redis.
- **Object Storage (`STORAGE_PROVIDER=auto`)**:
  - **Cloudflare R2**: set `S3_BUCKET`, `S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`, `S3_REGION=auto`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
  - **Supabase Storage (S3)**: set `S3_ENDPOINT=https://<project-ref>.supabase.co/storage/v1/s3`, `S3_REGION=<region>`, `S3_FORCE_PATH_STYLE=true`, plus S3 access keys.
  - **Local disk fallback**: leave `S3_BUCKET` and keys blank (`UPLOAD_DIR=./uploads`).

### Frontend (`apps/web/.env.local`)
```sh
cp apps/web/.env.example apps/web/.env.local
```
Keep `NEXT_PUBLIC_API_URL=http://localhost:3001` (or omit it to use Next.js's built-in `/api/*` dev proxy rewrite in `apps/web/next.config.ts`).

---

## 5. Run the Development Servers

Start both the Express API (`localhost:3001`) and Next.js frontend (`localhost:3000`) via Turborepo:

```sh
bun run dev
```

Or run services individually:
```sh
bun run --filter api dev
bun run --filter api worker   # only needed if RUN_WORKER=false
bun run --filter web dev
```

Useful local URLs:
- Landing page & app: [http://localhost:3000](http://localhost:3000)
- API health check: [http://localhost:3001/api/health](http://localhost:3001/api/health)
- OpenAPI 3.0 spec: [http://localhost:3001/openapi.json](http://localhost:3001/openapi.json)

---

## 6. Regenerating OpenAPI & Orval Clients

Whenever you update Zod schemas or routes in `packages/common` or `apps/api/src/openapi/registry.ts`, regenerate `apps/api/openapi.json` and the React Query hooks in `packages/ui-clients`:

```sh
bun run codegen
bun run build --filter=@repo/ui-clients
```

`openapi:generate` runs completely offline (no database connection required).

---

## 7. Running Tests, Typechecks, and Linting

```sh
bun run test          # Vitest suite (uses hermetic PGlite + pgvector in-process)
bun run check-types   # TypeScript checks across all packages & apps
bun run lint          # ESLint across all packages & apps
bun run build         # Full Turborepo production build
```
