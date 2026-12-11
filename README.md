# DocLens — Chat With Your Documents

DocLens is a full-stack TypeScript RAG application built from scratch with **Next.js**, **Express**, **Drizzle ORM**, **PostgreSQL + pgvector**, **Redis + BullMQ**, **Better Auth**, **Orval**, and **Google Gemini** (`@ai-sdk/google`).

Users can sign up, upload private documents (table-heavy PDFs, DOCX, CSV, Markdown, and plain text), inspect auto-generated document summaries and topics, upload new document versions that atomically supersede older ones, chat across all or selected active documents, verify every claim against clickable inline `[n]` source citations, and permanently hard-delete documents, embeddings, and stored files.

---

## Monorepo Architecture

```text
apps/
  api/                  Express + Drizzle + Better Auth + pgvector + BullMQ RAG backend (Dockerfile)
  web/                  Next.js 16 + Tailwind v4 + shadcn (Base UI) + Zustand frontend
packages/
  common/               @repo/common — shared Zod + OpenAPI schemas, AppError classes, constants
  providers/            @repo/providers — @repo/providers/ai (Gemini) & @repo/providers/storage (R2/S3 + local)
  ui-clients/           @repo/ui-clients — Orval-generated React Query hooks + typed SSE chat client
  eslint-config/        Shared ESLint presets
  typescript-config/    Shared tsconfig presets
docs/plans/             Backend, frontend, and polish plans
```

---

## Quick Start & Guides

- **Local Development**: See [LOCAL_DEVELOPMENT.md](./LOCAL_DEVELOPMENT.md)
- **Self-Hosting (Supabase / Self-Hosted Postgres, Cloudflare R2 / Supabase Storage / S3, Redis BullMQ, Docker, Next.js)**: See [SELF_HOSTING.md](./SELF_HOSTING.md)

### One-Command Backend Stack + Local Web Dev
1. Copy the environment templates and fill in `GOOGLE_GENERATIVE_AI_API_KEY`, a 32+ character `BETTER_AUTH_SECRET`, and optional Cloudflare R2 / S3 / Supabase Storage credentials (leave S3 vars blank to fall back to local disk storage):
   ```sh
   cp .env.example .env
   cp apps/api/.env.example apps/api/.env
   cp apps/web/.env.example apps/web/.env.local
   ```
2. Start PostgreSQL (`pgvector/pgvector:pg16`), Redis (`redis:7-alpine`), and the Express API via Docker Compose:
   ```sh
   docker compose up --build -d
   ```
3. Install dependencies and start the Next.js frontend:
   ```sh
   bun install
   bun run --filter web dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## How It Works

1. **Table-Aware Parsing (`apps/api/src/services/parser.service.ts`)**:
   - Uses `pdfjs-dist` to extract text items with `(x, y, width, fontSize)` coordinates per page.
   - Clusters items into horizontal visual rows, detects column gaps to reconstruct multi-column regions into Markdown tables (`| col | col |`), detects headings via font-size ratio, and preserves exact `pageNumber` metadata.
   - Also parses `.csv` (converted to Markdown tables), `.docx` (`mammoth`), `.md`, and `.txt`.
2. **Table-Preserving Chunking (`apps/api/src/services/chunker.service.ts`)**:
   - Packs prose within ~700 tokens (~100 token overlap) without crossing page boundaries so citations point to a single exact page.
   - Keeps Markdown tables whole whenever possible; oversized tables are split row-wise while repeating the header + separator row on every chunk.
3. **Async Ingestion Queue, Object Storage & Atomic Document Versioning**:
   - Stores original files in **Cloudflare R2 / Supabase Storage (S3) / any S3-compatible bucket** when configured (`S3StorageProvider`), or falls back automatically to a local disk volume (`LocalStorageProvider`).
   - When `REDIS_URL` is configured, uploads are stored immediately (`status: "processing"`) and queued onto **BullMQ** (`apps/api/src/queue/ingestion.queue.ts`) with exponential retry backoff — runnable either in-process (`RUN_WORKER=true`) or as dedicated worker containers (`node apps/api/dist/worker.js`). When `REDIS_URL` is omitted, ingestion runs inline.
   - Generates 768-dimensional embeddings (`gemini-embedding-001` with `RETRIEVAL_DOCUMENT` task type and exponential backoff on 429s) and a single-call document brief (`summary`, `keyTopics`, `suggestedQuestions`) before activating a version.
   - Uploading a new version (`POST /api/documents/:id/versions` or `replaceExisting`) ingests as `isActive = false`, then inside a single PostgreSQL transaction inserts chunks, marks prior versions `isActive = false`, and activates the new version. If anything fails mid-upload, the previous active version stays live.
4. **Strict Multi-Tenant Privacy & Hard Deletion**:
   - Every app table carries `user_id` referencing Better Auth's `user.id` (`ON DELETE CASCADE`).
   - Retrieval queries strictly filter `dc.user_id = $userId AND dv.is_active = true AND dv.status = 'ready'`.
   - `DELETE /api/documents/:id` hard-deletes the document, cascading across all versions, chunks, and vector embeddings in Postgres, and removes all version objects from R2/S3 (or local disk).
5. **Hybrid Retrieval, Grounded Streaming & OpenAPI Client Codegen**:
   - Combines pgvector cosine similarity (`<=>`) and PostgreSQL `tsvector` full-text ranking via Reciprocal Rank Fusion (RRF), gated by minimum relevance thresholds (`RELEVANCE.minVectorSimilarity`, `RELEVANCE.minFtsRank`).
   - When evidence is missing, the backend returns `confidence: "insufficient"` and refuses (`"I couldn't find this in your documents."`) without calling the generator.
   - Grounded answers stream over SSE (`citations` -> `delta`* -> `done`) at `temperature: 0.1` and verify every `[n]` reference against retrieved chunk IDs.
   - All REST endpoints are registered in `apps/api/src/openapi/registry.ts` using `@repo/common` Zod schemas, and Orval generates typed React Query hooks in `packages/ui-clients` so `apps/web` makes zero manual API calls.

---

## Key Decisions & Trade-Offs

| Decision | Choice | Why & Trade-Off |
|---|---|---|
| Vector storage | PostgreSQL + `pgvector` inside Drizzle | Works identically on self-hosted Postgres and Supabase (including Transaction Pooler `:6543`); transactional hard deletes (`ON DELETE CASCADE`); atomic SQL join on `is_active = true` + `user_id` prevents version/tenant drift. Trade-off: single-node Postgres scaling ceiling vs. managed vector DBs at 100M+ vectors. |
| Object storage | Cloudflare R2 / S3 / Supabase Storage primary with local disk fallback | Stateless API & separate worker containers work out of the box with R2/S3, while local dev needs zero cloud accounts (`STORAGE_PROVIDER=auto`). |
| Background jobs | Redis + BullMQ (`doclens-ingestion`) with inline fallback | Keeps HTTP uploads fast across separate DB/API/worker hosts and retries transient Gemini 429s, while still allowing zero-Redis local setups and hermetic tests. |
| PDF table extraction | `pdfjs-dist` coordinate clustering to Markdown | Fast, free, deterministic, and runs inside Node without Python/OCR sidecars. Trade-off: cannot extract text from image-only scanned PDFs without OCR. |
| API contract | Zod -> OpenAPI 3.0 -> Orval React Query hooks | Single source of truth for validation, docs (`/openapi.json`), and frontend hooks (`@repo/ui-clients`). Trade-off: SSE streaming requires a companion typed stream helper (`streamChatMessage`) alongside Orval's REST hooks. |
| Auth | Better Auth (`emailAndPassword` + `bearer` plugin) | Supports HttpOnly cookies locally and `set-auth-token` / `Authorization: Bearer` across separate frontend/API origins so third-party cookie restrictions never break login. |

---

## What We Chose Not to Build (and Why)

- **OCR / Vision pipeline for scanned image-only PDFs**: Adds heavy compute cost, latency, or paid multimodal API usage per page; native selectable-text PDFs cover the primary contract/manual/report workflow cleanly for v1.
- **Cross-encoder reranking**: Hybrid vector + full-text RRF with strict relevance gating gives strong precision without adding another model dependency or extra latency to the free Gemini tier.
- **Workspace/team sharing**: Intentionally omitted so privacy isolation remains single-owner and unambiguous (`user_id = caller`).

---

## Biggest Risks

1. **Image-only / scanned PDFs**: Because `pdfjs-dist` extracts text runs, scanned PDFs with no embedded text layer fail cleanly with `"No extractable text found in file"` rather than silently indexing empty chunks.
2. **Gemini AI Studio free-tier rate limits**: Large PDFs with many chunks can hit per-minute embedding quotas. Mitigated via batching (100 texts/call), exponential backoff on HTTP 429, and BullMQ job retries.
3. **Prompt injection inside third-party documents**: Documents written by others could contain adversarial instructions. Mitigated by separating system grounding instructions from user/context blocks and verifying citations against retrieved chunk IDs, though strict output-policy monitoring remains important.
4. **Multi-page or rotated complex PDF layouts**: Unusual multi-column magazine layouts or merged/rotated table cells can confuse heuristic row/column clustering compared to a dedicated layout-analysis model.

---

### Database Migrations (Drizzle ORM)

- Production migrations live in `apps/api/drizzle/` and are applied automatically on API/worker startup (`AUTO_MIGRATE=true`, protected by a PostgreSQL advisory lock via `apps/api/src/db/migrate.ts`).
- Root scripts: `bun run db:generate`, `bun run db:migrate`, `bun run db:push`, `bun run db:check`, and `bun run db:studio` (see `//db-scripts-usage` in `package.json` and [LOCAL_DEVELOPMENT.md](./LOCAL_DEVELOPMENT.md)).

---

## Verification

- `bun run test` — Vitest unit & integration suite (`apps/api/tests/*`), including PGlite + `pgvector` tests for Better Auth guards, tenant isolation, atomic versioning, hard delete, hybrid retrieval gating, SSE streaming, R2/S3 + local storage fallback, Supabase pooler config, async BullMQ job flow, parser, and chunker.
- `bun run check-types` — TypeScript checks across all workspace packages and apps.
- `bun run lint` — ESLint checks across all workspace packages and apps.
- `bun run build` — Production build for `@repo/common`, `@repo/providers`, `@repo/ui-clients`, `api`, and `web`.
