# DocLens AI Engineering Setup

This repository was planned and built using structured AI engineering workflows across specialized roles (planning, backend, frontend workspace, editorial landing page, and review/polish).

## Workspace Rules & Skills

- **Agent instructions (`AGENTS.md` & `.agents/skills/*`)**:
  - `ponytail`: Keep changes minimal, complete, and free of speculative abstractions while never cutting validation, security, or edge-case correctness.
  - `shadcn`: Enforce Base UI (`@base-ui/react`) composition (`render` prop instead of `asChild`), `FieldGroup`/`Field`, semantic tokens, `gap-*` spacing, and shadcn chat primitives (`MessageScroller`, `Message`, `Bubble`, `Marker`, `Trace`).
  - `frontend-design` & `design-taste-frontend`: Guide the landing page (`/`) toward a high-contrast architectural layout with an interactive `app-frame` product preview and zero generic AI landing-page clichés.
- **Planning (`docs/plans/`)**:
  - `docs/plans/backend-plan.md`: Schema, Better Auth integration, table-aware PDF parsing, versioning semantics, hybrid retrieval, and Orval OpenAPI pipeline.
  - `docs/plans/frontend-plan.md`: Disjoint ownership between landing page (`/`) and authenticated RAG workspace (`/login`, `/signup`, `/app`).
  - `docs/plans/final-polish-plan.md`: Verification checklist, deployment hygiene, and submission deliverables.

## Main Prompts & Workflow

1. **Architecture & Planning**: Mapped each early-user pain point in the ViralLens brief to concrete schema, retrieval, and UI invariants before writing application code.
2. **Backend (`feat/backend-rag-api`, PR #1)**: Built `@repo/common`, `@repo/providers`, `apps/api` (Express + Drizzle + `pgvector` + Better Auth + Gemini), Vitest + PGlite test suite, and Orval client generation into `@repo/ui-clients`.
3. **Landing Page (`feat/landing-page`, PR #2)**: Built `/` with an interactive 3-scenario `AppFrame` citation explorer and an accordion ledger for the six product guarantees.
4. **Frontend App (`feat/frontend-app`, PR #3)**: Built `/login`, `/signup`, and `/app` using Zustand stores, `@repo/ui-clients` React Query hooks, SSE streaming chat, clickable citation inspector, document briefs, version history, and hard delete confirmation.

## One Place the AI Was Wrong (and How We Caught It)

### Multipart `FormData` upload headers with Orval + Express `multer`
- **What the AI generated**: When generating `@repo/ui-clients` from `apps/api/openapi.json`, Orval emitted `headers: { 'Content-Type': 'multipart/form-data' }` on `postApiDocuments` and `postApiDocumentsIdVersions`. In `packages/ui-clients/src/mutator.ts`, the AI's initial fetch wrapper spread `config.headers` verbatim onto `fetch(...)`.
- **Why it was wrong**: Manually setting `Content-Type: multipart/form-data` without a `boundary=...` parameter prevents the browser's `fetch` implementation from injecting the generated multipart boundary, causing Express `multer` to reject real browser file uploads with `Multipart: Boundary not found` (even though Supertest's `.attach()` passed in API tests because Supertest sets its own header!).
- **How we caught and fixed it**: During code review of `packages/ui-clients/src/generated/api.ts` and `mutator.ts` before merging the frontend workspace PR, we spotted the hardcoded `Content-Type` header on the generated `FormData` calls and updated `apiMutator` in `packages/ui-clients/src/mutator.ts` to delete `Content-Type` whenever `config.data instanceof FormData`, letting `fetch` emit the exact boundary automatically.

### Secondary catches during review
- **Better Auth error payload shape**: Better Auth returns `{ code, message }` at the top level rather than `{ error: { code, message } }`. Updated `mutator.ts` and `stream.ts` to read `payload?.error ?? payload` so sign-in/sign-up validation messages display cleanly.
- **`react-markdown` inline `<p>` override**: Passing React's `Fragment` directly as the `p` component in `apps/web/components/chat/markdown.tsx` failed TypeScript `tsc --noEmit` because `Fragment` cannot accept an `HTMLParagraphElement` ref; replaced with `({ children }) => <>{children}</>`.
