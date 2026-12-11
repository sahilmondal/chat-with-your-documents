# Final Polish & Submission Plan

## 1. End-to-End Integration & Runtime Verification

1. **Monorepo Build & Type Safety**:
   - Run `bun install` and verify workspace resolution across `apps/api`, `apps/web`, `packages/common`, `packages/providers`, `packages/ui-clients`.
   - Run `bun run check-types`, `bun run lint`, and `bun run build` at the root via Turborepo.
2. **Docker & Deployment Readiness**:
   - Verify `apps/api/Dockerfile` builds cleanly (`docker build -f apps/api/Dockerfile .`) and runs with `PORT` and `DATABASE_URL`.
   - Verify root `docker-compose.yml` brings up Postgres (`pgvector/pgvector:pg16`) + `api` cleanly with `.env.example` documented.
   - Verify `apps/web` Vercel readiness (`next.config.ts`, `NEXT_PUBLIC_API_URL` config, no server-only secrets leaked to client bundle).
   - Verify `apps/api/.env.example`, `apps/web/.env.example`, and root `.env.example` exist and zero real secrets exist in git history or working tree.
3. **End-to-End Smoke Test**:
   - Start Postgres (`pgvector`) + `apps/api` + `apps/web` (or run automated E2E API + UI smoke script):
     - Register User A -> upload a multi-page PDF containing tables -> verify summary/topics/suggested questions appear.
     - Ask a grounded question -> verify streamed answer has clickable `[1]` citations pointing to exact page & table content.
     - Ask an out-of-scope question -> verify strict refusal / insufficient-evidence response without hallucination.
     - Upload v2 of the document -> verify v1 is marked superseded and chat answers reflect ONLY v2 data.
     - Register User B -> verify User B sees zero documents from User A and cannot access User A's document or chat session IDs.
     - Delete document as User A -> verify document, chunks, embeddings, and file are completely gone and unretrievable.

## 2. ViralLens Submission Deliverables

1. **Root `README.md`** covering every required prompt item clearly:
   - One-command local startup (`docker compose up` / `bun dev`) & deployment instructions (containerized Express API via `apps/api/Dockerfile`, Next.js web app, PostgreSQL + pgvector, and R2/S3 object storage or local disk fallback).
   - System architecture diagram & how RAG ingestion, table-aware PDF parsing, versioning, hybrid search, and streaming citations work.
   - Engineering decisions & trade-offs (e.g., `pgvector` + Postgres hybrid search vs. dedicated vector DB; coordinate-based `pdfjs-dist` table extraction vs. Vision/OCR pipeline; Orval OpenAPI codegen vs. tRPC; JWT Bearer + HttpOnly cookie auth).
   - What we explicitly chose NOT to build for v1 and why (e.g., OCR for scanned image-only PDFs, multi-user workspaces/sharing, background job queues like BullMQ, re-ranking cross-encoder).
   - Biggest product & technical risks (scanned PDFs without selectable text, LLM prompt injection via uploaded documents, Gemini free-tier rate limits, large table truncation).
2. **AI Setup Documentation (`CLAUDE.md` / `docs/ai-setup.md`)**:
   - Document the exact workspace rules, skill setup (`ponytail`, `shadcn`, `frontend-design`, `design-taste-frontend`), planning workflow (`docs/plans/*`), and one concrete place during implementation/review where an AI agent made a mistake and how we caught and fixed it.
3. **Git Hygiene**:
   - Clean, atomic conventional commits across feature branches and merged PRs.
   - Working tree clean (`git status` shows no leftover temp files or uncommitted edits).
