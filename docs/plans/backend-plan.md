# Backend Implementation Plan

## 1. Overview & Goals

Build a production-grade, multi-tenant RAG backend in TypeScript (`apps/api`) backed by PostgreSQL + `pgvector` and Google Gemini AI Studio (`@ai-sdk/google`), with shared schemas/utilities in `packages/common` and provider abstractions in `packages/providers`, exporting an OpenAPI 3.0 specification used by Orval to generate `packages/ui-clients`.

Every design decision directly addresses the ViralLens brief's core user pain points:
1. **Accuracy & Verifiability**: Hybrid search (pgvector cosine + Postgres full-text `tsvector` with RRF), strict relevance threshold gating, low-temperature grounded prompting (`temperature: 0.1`), and verified inline `[1]` citations linking to exact document, version, page number, and quoted chunk.
2. **Strict Tenant Privacy**: Authentication powered by **Better Auth** (`better-auth` with `drizzleAdapter` on PostgreSQL + `emailAndPassword` + `bearer()` plugin); every database query and storage lookup is scoped by `req.user.id`.
3. **Document Versioning**: Re-uploading a document (same normalized key or explicit `POST /api/documents/:id/versions`) creates `versionNumber + 1` in `processing` state and atomically supersedes prior versions only after indexing succeeds. Retrieval queries strictly filter `dv.is_active = true`.
4. **Table-Heavy PDFs**: Coordinate-aware `pdfjs-dist` parser that groups text items by `(x, y)` to reconstruct Markdown tables and preserve page numbers; table-aware chunker that keeps tables intact (or repeats headers across split chunks).
5. **Unfamiliar Documents**: Single Gemini ingestion call generates `summary`, `keyTopics`, and `suggestedQuestions` per document version so users immediately understand uploaded files.
6. **True Hard Deletion**: `DELETE /api/documents/:id` transactionally hard-deletes the document, all versions, and all chunk embeddings (`ON DELETE CASCADE`) and removes uploaded source files from storage.

---

## 2. Tech Stack & Packages

- **Runtime & Package Manager**: Node 24+ / Bun 1.4.5 workspaces (`turbo`)
- **Backend Framework**: `express` + `cors` + `helmet` + `cookie-parser` + `multer` (memory/temp upload with size & MIME validation)
- **Database & ORM**: PostgreSQL 16 + `pgvector` (compatible with Supabase Postgres & local Docker `pgvector/pgvector:pg16`), `drizzle-orm` + `drizzle-kit` + `postgres` (`postgres.js` driver)
- **AI & Embeddings**: Vercel AI SDK (`ai`, `@ai-sdk/google`) using free Gemini AI Studio API key (`GOOGLE_GENERATIVE_AI_API_KEY`)
  - Chat LLM: `gemini-2.5-flash` (env-configurable via `GEMINI_CHAT_MODEL`)
  - Summarization LLM: `gemini-2.5-flash-lite` or `gemini-2.5-flash` (env-configurable)
  - Embeddings: `gemini-embedding-001` with `outputDimensionality: 768` (env-configurable via `GEMINI_EMBEDDING_MODEL`)
- **Document Parsing**: `pdfjs-dist` (layout/table-aware PDF parsing with page numbers), `mammoth` (DOCX text extraction), built-in CSV/MD/TXT parsers
- **Authentication**: `better-auth` with `drizzleAdapter(db, { provider: "pg" })`, `emailAndPassword: { enabled: true }`, and `bearer()` plugin (`better-auth/plugins`) so both HttpOnly cookies and `Authorization: Bearer <token>` work seamlessly across local and cross-origin deployments.
- **OpenAPI & Codegen**: `zod` + `@asteasolutions/zod-to-openapi` -> `/openapi.json` (including Better Auth endpoints `/api/auth/sign-up/email`, `/api/auth/sign-in/email`, `/api/auth/sign-out`, `/api/auth/get-session`) -> `orval` generating `packages/ui-clients` (`@tanstack/react-query` hooks + TypeScript models)
- **Testing**: `vitest` + `supertest` (unit tests for parser, chunker, RRF/gating, versioning, and integration tests for auth isolation & hard delete)

---

## 3. Monorepo Package Structure

### `packages/common` (`@repo/common`)
Shared schemas, types, constants, and error utilities used by `apps/api` and `packages/ui-clients`:
- `src/errors.ts`: `AppError` hierarchy (`BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `PayloadTooLargeError`)
- `src/schemas/auth.ts`: `RegisterInputSchema`, `LoginInputSchema`, `UserSchema`, `AuthResponseSchema`
- `src/schemas/documents.ts`: `DocumentSchema`, `DocumentVersionSchema`, `DocumentDetailSchema`, `DocumentChunkPreviewSchema`, `UploadResponseSchema`
- `src/schemas/chat.ts`: `CreateSessionSchema`, `ChatSessionSchema`, `SendMessageSchema`, `CitationSchema`, `ChatMessageSchema`, `ConfidenceLevelSchema`
- `src/schemas/common.ts`: `ErrorResponseSchema`, `HealthResponseSchema`, `PaginatedMetaSchema`
- `src/constants.ts`: Supported MIME types, max file size (`25MB`), chunking defaults, relevance thresholds

### `packages/providers` (`@repo/providers`)
Clean provider modules (supporting `@repo/providers/ai` and `@repo/providers/storage` subpath exports):
- `src/ai/index.ts`:
  - `createAiProvider({ apiKey, chatModel, embeddingModel })`
  - `embedTexts(texts: string[])`: batched Gemini embeddings (respecting batch limits & retry on 429)
  - `embedQuery(text: string)`: single query embedding (`RETRIEVAL_QUERY` task type if supported)
  - `generateDocumentMetadata(text: string, fileName: string)`: structured JSON summary, key topics, and 3 starter questions
  - `streamGroundedAnswer({ question, history, chunks })`: low-temperature grounded RAG stream with strict refusal rules and inline `[n]` citation instructions
- `src/storage/index.ts`:
  - `StorageProvider` interface (`put`, `getStream`, `deletePrefix`, `exists`)
  - `LocalStorageProvider`: writes safely under `UPLOAD_DIR/<userId>/<documentId>/<versionId>/<filename>` with path traversal guards

### `apps/api`
- `src/config/env.ts`: Zod-validated environment variables (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_GENERATIVE_AI_API_KEY`, `PORT`, `CORS_ORIGIN`, `UPLOAD_DIR`, `GEMINI_CHAT_MODEL`, `GEMINI_EMBEDDING_MODEL`)
- `src/db/schema.ts`: Drizzle tables — Better Auth tables (`user`, `session`, `account`, `verification` with `text` IDs) + app tables (`documents`, `documentVersions`, `documentChunks` with 768-dim `vector` + `tsvector`, `chatSessions`, `chatMessages` referencing `user.id` as `text`) + SQL migration/init ensuring `CREATE EXTENSION IF NOT EXISTS vector` and HNSW + GIN indexes
- `src/db/index.ts`: Drizzle client + connection helper + `ensureDbReady()`
- `src/auth/index.ts`: `betterAuth({ database: drizzleAdapter(db, { provider: 'pg', schema }), emailAndPassword: { enabled: true }, plugins: [bearer()], trustedOrigins: [...] })`
- `src/middleware/auth.ts`: `requireAuth` calling `auth.api.getSession({ headers: fromNodeHeaders(req.headers) })` and attaching `req.user` (`{ id, email, name }`)
- `src/middleware/error.ts`: Central Express error handler returning consistent `ErrorResponse` JSON
- `src/services/parser.service.ts`:
  - `parseDocument(buffer, mimeType, fileName)` -> `{ pages: ParsedPage[], pageCount: number }`
  - PDF coordinate-based row/column clustering -> Markdown tables + headings + plain text per page
  - CSV -> Markdown table, DOCX -> clean text/paragraphs, TXT/MD -> structured sections
- `src/services/chunker.service.ts`:
  - Table-preserving chunker (`maxTokens ~ 700`, `overlapTokens ~ 100`)
  - Never splits short Markdown tables; splits oversized tables by rows while repeating header + separator row
  - Preserves `pageNumber`, `sectionTitle`, and `chunkType` (`'text' | 'table'`)
- `src/services/ingestion.service.ts`:
  - Handles new document upload & new version upload
  - Runs parse -> chunk -> embed -> metadata summary -> DB transaction (insert chunks, supersede old versions atomically, activate new version)
  - Synchronous or immediate-status processing (returns document immediately or awaits fast ingestion with clear status `'processing' | 'ready' | 'failed'` so large PDFs don't time out and UI can poll status cleanly)
- `src/services/retrieval.service.ts`:
  - Hybrid search: pgvector cosine distance + `tsvector` full-text search over `document_chunks` joined with `document_versions` (`is_active = true`, `status = 'ready'`) filtered strictly by `user_id = $userId` (and optional `documentIds`)
  - RRF fusion + relevance threshold check (`insufficient` confidence if no chunk passes minimum similarity/keyword bar)
- `src/services/chat.service.ts`:
  - Session CRUD (user-scoped), message persistence, SSE streaming endpoint (`data: {"type":"citations",...}`, `data: {"type":"delta","text":"..."}`, `data: {"type":"done","message":...}`)
- `src/openapi/registry.ts`: Builds OpenAPI 3.0 spec from `@repo/common` Zod schemas and serves `/openapi.json`
- `src/routes/`:
  - `health.routes.ts` (`GET /api/health`)
  - Better Auth handler mounted at `/api/auth` (`toNodeHandler(auth)` mounted before `express.json()`): `POST /api/auth/sign-up/email`, `POST /api/auth/sign-in/email`, `POST /api/auth/sign-out`, `GET /api/auth/get-session`
  - `documents.routes.ts` (`GET /api/documents`, `POST /api/documents`, `GET /api/documents/:id`, `POST /api/documents/:id/versions`, `GET /api/documents/:id/versions/:versionId/file`, `GET /api/documents/:id/chunks`, `DELETE /api/documents/:id`)
  - `chat.routes.ts` (`GET /api/chat/sessions`, `POST /api/chat/sessions`, `GET /api/chat/sessions/:id`, `PATCH /api/chat/sessions/:id`, `DELETE /api/chat/sessions/:id`, `POST /api/chat/sessions/:id/messages`)
- `Dockerfile` & `.dockerignore`: Multi-stage production Dockerfile for containerized self-hosting
- Root `docker-compose.yml`: One-command local startup (`postgres` with `pgvector:pg16` + `api` + optional `web` or local dev instructions)

### `packages/ui-clients` (`@repo/ui-clients`)
- `orval.config.ts`: Points to generated `apps/api/openapi.json` snapshot (exported via script `bun run openapi:generate` so codegen doesn't require a live DB!)
- `src/mutator.ts`: Custom fetch mutator using configurable `baseUrl` (`NEXT_PUBLIC_API_URL`), attaching Bearer token from auth store + `credentials: 'include'`, and normalizing API errors
- `src/generated/`: Orval-generated React Query hooks (`useGetDocuments`, `usePostDocuments`, `useDeleteDocumentsId`, `usePostChatSessionsIdMessages`, etc.) + TypeScript schemas
- `src/stream.ts`: Typed SSE streaming client for `POST /api/chat/sessions/:id/messages` using the exact generated request/response/citation types from OpenAPI

---

## 4. API Contract Summary

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Health + DB readiness check |
| `POST` | `/api/auth/sign-up/email` | Better Auth email+password registration (sets session cookie & `set-auth-token` header / token) |
| `POST` | `/api/auth/sign-in/email` | Better Auth email+password sign in (sets session cookie & `set-auth-token` header / token) |
| `POST` | `/api/auth/sign-out` | Better Auth sign out (invalidates session & clears cookie) |
| `GET` | `/api/auth/get-session` | Better Auth current session + user |
| `GET` | `/api/documents` | List user's documents with active version metadata & version count |
| `POST` | `/api/documents` | Multipart upload (`file`, optional `title`, `replaceExisting`) |
| `GET` | `/api/documents/:id` | Get document details, active version summary/topics/questions, and version history |
| `POST` | `/api/documents/:id/versions` | Upload a new version of an existing document (supersedes old version on success) |
| `GET` | `/api/documents/:id/chunks` | Get indexed chunks for active version (with optional `?versionId=` & `?page=`) |
| `GET` | `/api/documents/:id/versions/:versionId/file` | Authorized download/stream of original file |
| `DELETE` | `/api/documents/:id` | Hard-delete document, all versions, chunks, embeddings, and stored files |
| `GET` | `/api/chat/sessions` | List user's chat sessions |
| `POST` | `/api/chat/sessions` | Create chat session (optional `title`, `documentIds` scope) |
| `GET` | `/api/chat/sessions/:id` | Get session + messages + stored citations |
| `PATCH` | `/api/chat/sessions/:id` | Update session title or `documentIds` filter |
| `DELETE` | `/api/chat/sessions/:id` | Hard-delete chat session & messages |
| `POST` | `/api/chat/sessions/:id/messages` | Send user prompt -> hybrid RAG retrieval -> SSE stream of citations, tokens, confidence & final persisted message |

---

## 5. Verification Plan (Before PR Merge)

1. Export OpenAPI JSON and run Orval to verify `packages/ui-clients` generates cleanly with zero TypeScript errors.
2. Run `turbo run check-types` and `turbo run lint` across all workspaces.
3. Run Vitest unit + integration suite covering:
   - Table-aware PDF/CSV parsing & table-preserving chunking
   - Strict tenant isolation (User B cannot list, query, or delete User A's documents or sessions)
   - Document versioning (v2 upload supersedes v1; retrieval returns ONLY v2 chunks)
   - Hard deletion (deleted document chunks and storage files are completely removed and unretrievable)
   - Grounded RAG refusal when retrieval scores fall below threshold
4. Validate `apps/api/Dockerfile` builds cleanly (`docker build`).
