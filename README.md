# DocLens — Chat With Your Documents

DocLens is a full-stack TypeScript RAG application built from scratch with **Next.js**, **Express**, **Drizzle ORM**, **PostgreSQL + pgvector**, **Better Auth**, **Orval**, and **Google Gemini** (`@ai-sdk/google`).

Users can sign up, upload private documents (table-heavy PDFs, DOCX, CSV, Markdown, and plain text), inspect auto-generated document summaries and topics, upload new document versions that atomically supersede older ones, chat across all or selected active documents, verify every claim against clickable inline `[n]` source citations, and permanently hard-delete documents and their embeddings.

---

## Monorepo Architecture

```text
apps/
  api/                  Express + Drizzle + Better Auth + pgvector RAG backend (Dokploy Dockerfile)
  web/                  Next.js 16 + Tailwind v4 + shadcn (Base UI) + Zustand frontend (Vercel)
packages/
  common/               @repo/common — shared Zod + OpenAPI schemas, AppError classes, constants
  providers/            @repo/providers — @repo/providers/ai (Gemini) & @repo/providers/storage
  ui-clients/           @repo/ui-clients — Orval-generated React Query hooks + typed SSE chat client
  eslint-config/        Shared ESLint presets
  typescript-config/    Shared tsconfig presets
docs/plans/             Backend, frontend, and polish plans
```

---

## How to Run Locally

### Prerequisites
- [Bun](https://bun.sh/) `>= 1.4.5` & Node.js `>= 24`
- Docker (for local Postgres + `pgvector`) **or** a Supabase PostgreSQL connection string with `pgvector` enabled
- A free [Google AI Studio API key](https://aistudio.google.com/apikey) (`GOOGLE_GENERATIVE_AI_API_KEY`)

### Option A: One-command backend stack + local web dev
1. Copy the environment templates and fill in `GOOGLE_GENERATIVE_AI_API_KEY` and a 32+ character `BETTER_AUTH_SECRET`:
   ```sh
   cp .env.example .env
   cp apps/api/.env.example apps/api/.env
   cp apps/web/.env.example apps/web/.env.local
   ```
2. Start PostgreSQL (`pgvector/pgvector:pg16`) and the Express API in Docker:
   ```sh
   docker compose up --build -d
   ```
3. Install dependencies and start the Next.js frontend:
   ```sh
   bun install
   bun run --filter web dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

### Option B: Full local dev (Postgres in Docker, API + Web via Turborepo)
```sh
docker compose up postgres -d
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
bun install
bun run build
bun run dev
```
- Web app: [http://localhost:3000](http://localhost:3000)
- Express API: [http://localhost:3001](http://localhost:3001)
- OpenAPI spec: [http://localhost:3001/openapi.json](http://localhost:3001/openapi.json)

### Deployment
- **Express API on Dokploy**: Build from repository root using `apps/api/Dockerfile` (`docker build -f apps/api/Dockerfile .`), mount a persistent volume at `/app/uploads`, and set `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `CORS_ORIGIN`, and `GOOGLE_GENERATIVE_AI_API_KEY`.
- **PostgreSQL (Supabase or self-hosted)**: The API runs idempotent startup DDL (`apps/api/src/db/bootstrap.ts`) enabling `CREATE EXTENSION IF NOT EXISTS vector`, tables, HNSW vector index, and GIN full-text index automatically.
- **Next.js Frontend on Vercel**: Root directory `apps/web`, set `NEXT_PUBLIC_API_URL` to your Dokploy API origin.

---

## How It Works

1. **Table-Aware Parsing (`apps/api/src/services/parser.service.ts`)**:
   - Uses `pdfjs-dist` to extract text items with `(x, y, width, fontSize)` coordinates per page.
   - Clusters items into horizontal visual rows, detects column gaps to reconstruct multi-column regions into Markdown tables (`| col | col |`), detects headings via font-size ratio, and preserves exact `pageNumber` metadata.
   - Also parses `.csv` (converted to Markdown tables), `.docx` (`mammoth`), `.md`, and `.txt`.
2. **Table-Preserving Chunking (`apps/api/src/services/chunker.service.ts`)**:
   - Packs prose within ~700 tokens (~100 token overlap) without crossing page boundaries so citations point to a single exact page.
   - Keeps Markdown tables whole whenever possible; oversized tables are split row-wise while repeating the header + separator row on every chunk.
3. **Ingestion & Atomic Document Versioning (`apps/api/src/services/ingestion.service.ts`)**:
   - Generates 768-dimensional embeddings (`gemini-embedding-001` with `RETRIEVAL_DOCUMENT` task type and exponential backoff on 429s) and a single-call document brief (`summary`, `keyTopics`, `suggestedQuestions`) before activating a version.
   - Uploading a new version (`POST /api/documents/:id/versions` or `replaceExisting`) ingests as `isActive = false`, then inside a single PostgreSQL transaction inserts chunks, marks prior versions `isActive = false`, and activates the new version. If anything fails mid-upload, the previous active version remains untouched.
4. **Strict Multi-Tenant Privacy & Hard Deletion**:
   - Every app table carries `user_id` referencing Better Auth's `user.id` (`ON DELETE CASCADE`).
   - Retrieval queries strictly filter `dc.user_id = $userId AND dv.is_active = true AND dv.status = 'ready'`.
   - `DELETE /api/documents/:id` hard-deletes the document, cascading across all versions, chunks, and vector embeddings in Postgres, and removes the user's stored files on disk.
5. **Hybrid Retrieval, Grounded Streaming & OpenAPI Client Codegen**:
   - Combines pgvector cosine similarity (`<=>`) and PostgreSQL `tsvector` full-text ranking via Reciprocal Rank Fusion (RRF), gated by minimum relevance thresholds (`RELEVANCE.minVectorSimilarity`, `RELEVANCE.minFtsRank`).
   - When evidence is missing, the backend returns `confidence: "insufficient"` and refuses (`"I couldn't find this in your documents."`) without calling the generator.
   - Grounded answers stream over SSE (`citations` -> `delta`* -> `done`) at `temperature: 0.1` and verify every `[n]` reference against retrieved chunk IDs.
   - All REST endpoints are registered in `apps/api/src/openapi/registry.ts` using `@repo/common` Zod schemas, and Orval generates typed React Query hooks in `packages/ui-clients` so `apps/web` makes zero manual API calls.

---

## Key Decisions & Trade-Offs

| Decision | Choice | Why & Trade-Off |
|---|---|---|
| Vector storage | PostgreSQL + `pgvector` inside Drizzle | Zero extra database cost/service; transactional hard deletes (`ON DELETE CASCADE`); atomic SQL join on `is_active = true` + `user_id` prevents version/tenant drift. Trade-off: single-node Postgres scaling ceiling vs. managed vector DBs at 100M+ vectors. |
| PDF table extraction | `pdfjs-dist` coordinate clustering to Markdown | Fast, free, deterministic, and runs inside Node without Python/OCR sidecars. Trade-off: cannot extract text from image-only scanned PDFs without OCR. |
| API contract | Zod -> OpenAPI 3.0 -> Orval React Query hooks | Single source of truth for validation, docs (`/openapi.json`), and frontend hooks (`@repo/ui-clients`). Trade-off: SSE streaming requires a companion typed stream helper (`streamChatMessage`) alongside Orval's REST hooks. |
| Auth | Better Auth (`emailAndPassword` + `bearer` plugin) | Supports HttpOnly cookies locally and `set-auth-token` / `Authorization: Bearer` cross-origin (Vercel -> Dokploy) so third-party cookie restrictions never break login. |
| File storage | Local disk volume behind `StorageProvider` | Zero S3/cloud storage configuration for self-hosting on Dokploy; easily swappable via `@repo/providers/storage`. |

---

## What We Chose Not to Build (and Why)

- **OCR / Vision pipeline for scanned image-only PDFs**: Adds heavy compute cost, latency, or paid multimodal API usage per page; native selectable-text PDFs cover the primary contract/manual/report workflow cleanly for v1.
- **Background job queue (Redis / BullMQ)**: Keeps local startup to Postgres + Node/Bun and Dokploy deployment to a single container. Ingestion runs synchronously on upload so version activation is immediately verifiable.
- **Cross-encoder reranking**: Hybrid vector + full-text RRF with strict relevance gating gives strong precision without adding another model dependency or extra latency to the free Gemini tier.
- **Workspace/team sharing**: Intentionally omitted so privacy isolation remains single-owner and unambiguous (`user_id = caller`).

---

## Biggest Risks

1. **Image-only / scanned PDFs**: Because `pdfjs-dist` extracts text runs, scanned PDFs with no embedded text layer return `"No extractable text found in file"` rather than silently indexing empty chunks.
2. **Gemini AI Studio free-tier rate limits**: Large PDFs with many chunks can hit per-minute embedding quotas. Mitigated via batching (100 texts/call) and exponential backoff on HTTP 429, though very large concurrent uploads would benefit from a rate-limited queue in v2.
3. **Prompt injection inside third-party documents**: Documents written by others could contain adversarial instructions. Mitigated by separating system grounding instructions from user/context blocks and verifying citations against retrieved chunk IDs, though strict output-policy monitoring remains important.
4. **Multi-page or rotated complex PDF layouts**: Unusual multi-column magazine layouts or merged/rotated table cells can confuse heuristic row/column clustering compared to a dedicated layout-analysis model.

---

## Verification

- `bun run test` — 41 Vitest tests across 8 suites (`apps/api/tests/*`), including PGlite + `pgvector` integration tests for Better Auth guards, tenant isolation, atomic versioning, hard delete, hybrid retrieval gating, SSE streaming, parser, and chunker.
- `bun run check-types` — TypeScript checks across all workspace packages and apps.
- `bun run lint` — ESLint checks across all workspace packages and apps.
- `bun run build` — Production build for `@repo/common`, `@repo/providers`, `@repo/ui-clients`, `api`, and `web`.
