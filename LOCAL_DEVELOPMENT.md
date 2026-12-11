# Local Development Guide

This guide walks through running **DocLens** (`apps/api` + `apps/web` + PostgreSQL with `pgvector`) locally for development and testing.

---

## 1. Prerequisites

- **Bun** `>= 1.4.5`
- **Node.js** `>= 24`
- **PostgreSQL 16+ with `pgvector`** — easiest via Docker (`docker compose up postgres -d`), or any local/hosted Postgres database with the `vector` extension available (e.g. Supabase).
- **Google AI Studio API Key** (free tier works): [aistudio.google.com/apikey](https://aistudio.google.com/apikey)
- **Optional — Cloudflare R2 (or S3-compatible bucket)**: If omitted, DocLens automatically falls back to storing uploaded files on local disk at `UPLOAD_DIR=./uploads`.

---

## 2. Clone & Install Dependencies

```sh
git clone https://github.com/sahilmondal/chat-with-your-documents.git
cd chat-with-your-documents
bun install
```

Build the shared workspace packages (`@repo/common`, `@repo/providers`, `@repo/ui-clients`) once so TypeScript references resolve immediately:

```sh
bun run build --filter=@repo/common --filter=@repo/providers --filter=@repo/ui-clients
```

---

## 3. Start PostgreSQL + `pgvector`

Start the bundled Postgres container (configured with `pgvector/pgvector:pg16`):

```sh
docker compose up postgres -d
```

Wait until Postgres is healthy (`docker compose ps`). On API startup, `apps/api/src/db/bootstrap.ts` runs idempotent DDL to enable `vector`, create all Better Auth & application tables, and build the HNSW vector index + GIN full-text index.

---

## 4. Configure Environment Variables

### Backend (`apps/api/.env`)
```sh
cp apps/api/.env.example apps/api/.env
```
Set at minimum:
- `DATABASE_URL=postgres://doclens:doclens@localhost:5432/doclens`
- `BETTER_AUTH_SECRET=<random string >= 32 chars>` (e.g. `openssl rand -base64 48`)
- `GOOGLE_GENERATIVE_AI_API_KEY=<your-gemini-api-key>`

#### Choosing Object Storage (Cloudflare R2 / S3 vs Local Disk)
By default `STORAGE_PROVIDER=auto`:
- **Option 1: Cloudflare R2 (primary when configured)**
  ```env
  STORAGE_PROVIDER=auto
  S3_BUCKET=your-r2-bucket-name
  S3_ENDPOINT=https://<cloudflare-account-id>.r2.cloudflarestorage.com
  S3_REGION=auto
  S3_ACCESS_KEY_ID=<r2-access-key-id>
  S3_SECRET_ACCESS_KEY=<r2-secret-access-key>
  ```
- **Option 2: Local disk fallback**
  Leave `S3_BUCKET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` blank (or set `STORAGE_PROVIDER=local`). Files are stored safely under `UPLOAD_DIR=./uploads`.

### Frontend (`apps/web/.env.local`)
```sh
cp apps/web/.env.example apps/web/.env.local
```
- Keep `NEXT_PUBLIC_API_URL=http://localhost:3001` (or omit it to use Next.js's built-in `/api/*` dev proxy rewrite in `apps/web/next.config.ts`).

---

## 5. Run the Development Servers

Start both the Express API (`localhost:3001`) and Next.js frontend (`localhost:3000`) via Turborepo:

```sh
bun run dev
```

Or run them individually:
```sh
bun run --filter api dev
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
