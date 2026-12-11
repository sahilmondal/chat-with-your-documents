# AI Engineering Setup & Workflow (`docs/ai-setup.md`)

This document captures the workspace rules, local skills, planning documents, main orchestration prompts, and concrete review catches used to build **DocLens**.

---

## 1. Workspace Rules & Local Skills

### Repository Agent Rules
- **[AGENTS.md](../AGENTS.md)**: Turborepo agent rules (resolve installed `turbo` docs and keep the managed Turborepo block intact).
- **[CLAUDE.md](../CLAUDE.md)**: Concise top-level summary of workspace conventions, workflow stages, and review catches.

### Local Skills (`.agents/skills/*`)
- **`ponytail`** (`.agents/skills/ponytail/SKILL.md`): Full mode — write the smallest complete change that solves the problem without speculative abstractions or boilerplate bloat, while never cutting trust-boundary validation, security, error handling, or tests.
- **`shadcn`** (`.agents/skills/shadcn/SKILL.md`): Enforce `@base-ui/react` (`base-nova` style) composition (`render` prop instead of `asChild`), `FieldGroup` + `Field`, semantic theme tokens, `gap-*` layout spacing, `toast.add()`, and the shadcn chat primitives (`MessageScroller`, `Message`, `Bubble`, `Marker`, `Trace`).
- **`frontend-design`** (`.agents/skills/frontend-design/SKILL.md`): Intentional typography (`Geist` + `Geist_Mono`), daylight-first architectural palette, plain-spoken copy, and restraint against generic AI landing-page clichés.
- **`design-taste-frontend`** (`.agents/skills/design-taste-frontend/SKILL.md`): Software landing-page structure built around a real interactive `app-frame` product preview on the first screen, equal left/right margins, and accessible micro-interactions.

---

## 2. Planning Workflow (`docs/plans/*`)

Before implementation began, architectural decisions were written and committed to `docs/plans/`:
- **[docs/plans/backend-plan.md](./plans/backend-plan.md)**: Multi-tenant Drizzle + `pgvector` schema, Better Auth (`emailAndPassword` + `bearer` plugin), coordinate-aware `pdfjs-dist` table extraction, table-preserving chunking, atomic document version superseding, hybrid RRF retrieval with strict refusal gating, OpenAPI 3.0 generation, and Orval React Query codegen.
- **[docs/plans/frontend-plan.md](./plans/frontend-plan.md)**: Disjoint ownership split between the editorial landing page (`/`) and the authenticated RAG workspace (`/login`, `/signup`, `/app`) backed by `@repo/ui-clients` and Zustand.

---

## 3. Main Prompts & Delivery Stages

1. **Architecture & Plans**: Map each ViralLens user pain point (wrong answers/citations, private isolation, stale document versions, table-heavy PDFs, unfamiliar documents, and true hard deletion) to database constraints, API contracts, and UI flows.
2. **Backend, Shared Packages & Orval Client (`feat/backend-rag-api`, PR #1)**: Build `@repo/common`, `@repo/providers`, `apps/api`, Vitest + PGlite integration tests, and `@repo/ui-clients` generated from `apps/api/openapi.json` (zero manual `fetch` calls in `apps/web`).
3. **Landing Page (`feat/landing-page`, PR #2)**: Build `/` with an interactive 3-scenario `AppFrame` citation explorer (revenue table, superseded SLA contract, strict out-of-scope refusal) and an accordion ledger of the six system guarantees.
4. **Authenticated Workspace (`feat/frontend-app`, PR #3)**: Build `/login`, `/signup`, and `/app` using Zustand (`useAuthStore`, `useWorkspaceStore`), `@repo/ui-clients` hooks, SSE streaming chat, clickable `[n]` source inspector, document briefs, version history, and hard-delete confirmation.
5. **Cloudflare R2 / S3, Supabase & Redis BullMQ (`feat/supabase-redis-queue`, PR #4)**: Add `S3StorageProvider` (R2 / Supabase Storage / S3 primary with local disk fallback), Supabase Transaction Pooler (`:6543`) `prepare: false` handling, BullMQ + Redis background ingestion queue (`doclens-ingestion` with inline fallback), and `SELF_HOSTING.md` / `LOCAL_DEVELOPMENT.md`.

---

## 4. One Place the AI Was Wrong (and How We Caught It)

### Hardcoded `Content-Type: multipart/form-data` breaking browser file uploads
- **What the AI generated**: When Orval generated `packages/ui-clients/src/generated/api.ts` from `apps/api/openapi.json`, the multipart endpoints (`postApiDocuments` and `postApiDocumentsIdVersions`) emitted `headers: { 'Content-Type': 'multipart/form-data' }`. The initial `apiMutator` in `packages/ui-clients/src/mutator.ts` spread `config.headers` directly into `fetch(...)`.
- **Why it was wrong**: Sending `Content-Type: multipart/form-data` without an explicit `boundary=...` parameter overrides `fetch`'s automatic boundary generation for `FormData`, causing Express `multer` to reject browser uploads with `Multipart: Boundary not found`. Supertest's `.attach()` in API integration tests passed because Supertest builds its own multipart boundary header, hiding the bug from backend tests.
- **How we caught and fixed it**: During code review of the generated Orval client (`packages/ui-clients/src/generated/api.ts`) and `mutator.ts` before merging PR #3, we noticed the bare `Content-Type` header on the `FormData` mutations and updated `apiMutator` in `packages/ui-clients/src/mutator.ts` to delete `Content-Type` whenever `config.data instanceof FormData`.

### Other Review Catches Fixed Before Merging
- **Better Auth top-level error JSON**: Better Auth returns `{ code, message }` at the root rather than `{ error: { code, message } }`. Updated `mutator.ts` and `stream.ts` to read `obj?.error ?? obj` so auth validation errors display cleanly.
- **`DocumentListItem.latestVersion` for async BullMQ polling**: When a background worker processes `v1` (`activeVersion === null`) or `v2` (`activeVersion` remains `v1`), polling only `activeVersion?.status === "processing"` misses the in-flight version. Added `latestVersion` to `DocumentListItemSchema` and updated `app-sidebar.tsx` and `documents-view.tsx` to poll and render `latestVersion`.
- **Docker build context on Windows (`**/node_modules`)**: `.dockerignore` initially listed `node_modules` without `**/`, allowing host workspace junctions under `packages/*/node_modules` to overwrite Linux symlinks during `COPY . .` in `apps/api/Dockerfile`. Switching to `**/node_modules` fixed the container build.
