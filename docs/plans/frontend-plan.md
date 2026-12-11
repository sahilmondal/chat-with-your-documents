# Frontend & Landing Page Implementation Plan

## 1. Overview & Goals

Build a polished, production-grade Next.js 16 + Tailwind CSS v4 + shadcn/ui (`base-nova` / `@base-ui/react`) frontend in `apps/web` that serves both:
1. **A distinctive, editorial product landing page (`/`)** showcasing the product's actual interactive document-chat & citation experience, built in the spirit of `$frontend-design` and `$design-taste-frontend`.
2. **An authenticated full-stack RAG workspace (`/login`, `/signup`, `/app`)** powered exclusively by Orval-generated hooks and clients from `@repo/ui-clients` and Zustand state management — zero manual `fetch()` calls in UI components.

To enable clean parallel execution and separate PRs without merge conflicts:
- **Landing Page Agent** owns `/` (`apps/web/app/page.tsx`) and `apps/web/components/landing/*` (plus landing metadata/styles scoped cleanly).
- **Frontend App Agent** owns `/login`, `/signup`, `/app` (`apps/web/app/(auth)/*`, `apps/web/app/app/*`), shared app providers (`QueryClientProvider`, Toast provider, auth bootstrap), `apps/web/stores/*` (Zustand), `apps/web/components/workspace/*`, `apps/web/components/documents/*`, and `apps/web/components/chat/*`.

---

## 2. Tech Stack & Conventions (`apps/web`)

- **Framework**: Next.js 16 App Router (`apps/web`), React 19, TypeScript strict
- **Styling & UI**: Tailwind CSS v4 + existing shadcn/ui components in `apps/web/components/ui/*` (Base UI variant — note `render` prop instead of `asChild`, `FieldGroup`/`Field`, `MessageScroller`/`Message`/`Bubble`/`Trace`/`Attachment`/`Marker` chat primitives, `Dialog`, `Sheet`, `Tabs`, `Badge`, `Table`, `Skeleton`, `Empty`, `Alert`, `toast.add()`)
- **API Client**: `@repo/ui-clients` (Orval-generated TanStack React Query hooks + typed SSE chat stream consumer)
- **Client State**: `zustand` (`useAuthStore`, `useWorkspaceStore` for active session ID, selected document scope, citation inspector drawer state, active upload queue)
- **Icons**: `lucide-react` (using `data-icon="inline-start"` / `data-icon="inline-end"` inside buttons)
- **Markdown & Table Rendering**: `react-markdown` + `remark-gfm` for clean rendering of assistant Markdown answers and reconstructed tables from PDFs

---

## 3. Workstream A: Landing Page (`apps/web/app/page.tsx` + `components/landing/*`)

### Design Direction
- **Identity**: **DocLens** — precision document intelligence for contracts, policies, manuals, and table-heavy reports.
- **Palette & Typography**: Crisp high-contrast daylight-first architectural palette (`#FAFAFA` / `#FFFFFF` paper surface, `#09090B` ink, `#E4E4E7` hairline rules, `#0F766E` deep archival teal accent — no cliché purple gradients, no terracotta cream defaults, no generic SaaS card grids). Uses the repo's `Geist` + `Geist_Mono` variables cleanly.
- **Structure (One section per viewport, equal left/right edges)**:
  1. **Top Navigation**: Brand mark (`DocLens`), anchor links (`How it works`, `Guarantees`, `Architecture`), `Sign in`, and primary CTA (`Open workspace` -> `/app` or `/signup`).
  2. **Hero + Live Interactive App Preview (`app-frame`)**: Direct, plain-spoken headline ("Ask your documents. Verify every line."), concise subcopy, primary CTA, and a realistic interactive `app-frame` showing a real contract/financial PDF table question, grounded answer with clickable `[1]` `[2]` citations, and side-by-side verified source chunk + page number preview (interactive sample tabs so reviewers can click citations right on the landing page!).
  3. **Core Guarantees Section**: How DocLens solves the 6 real-world problems without marketing fluff (Table-aware PDF extraction, Atomic version superseding, Strict tenant isolation, Hard deletion, Auto-generated document briefs, Refusal when evidence is missing).
  4. **How the Pipeline Works**: Clean visual flow (Upload PDF/DOCX/CSV -> Row-preserving Markdown table & prose chunking -> Hybrid pgvector + full-text retrieval -> Grounded Gemini stream with verified citations).
  5. **Footer CTA & Links**: Clear path to sign up or sign in, plus architecture link to repository/docs.

---

## 4. Workstream B: Authenticated RAG App (`apps/web/app/(auth)/*`, `apps/web/app/app/*`)

### Routes & Pages
1. **`/login` & `/signup`**:
   - Clean split or centered card layout using shadcn `Card`, `FieldGroup`, `Field`, `FieldLabel`, `Input`, `Button`, `Alert`, `Spinner`.
   - Calls Orval Better Auth hooks (`usePostApiAuthSignInEmail` / `usePostApiAuthSignUpEmail`), updates Zustand `useAuthStore` (`token`, `user`), and redirects to `/app`.
   - Protected route wrapper on `/app`: checks auth via `useGetApiAuthGetSession`, redirects unauthenticated users to `/login`.

2. **`/app` (Unified Document & Chat Workspace)**:
   Uses shadcn `SidebarProvider` / `Sidebar` / `SidebarInset` + responsive drawers:
   - **Left Sidebar**:
     - Brand header + user menu (email, sign out)
     - **New Chat** button (`usePostApiChatSessions`)
     - **Chat History** list (`useGetApiChatSessions`) with rename/delete (`useDeleteApiChatSessionsId`)
     - **Document Library** quick panel with upload trigger, status badges (`Processing`, `Ready`, `Failed`), active version badge (`v2`), and document scope checkboxes (chat across *All active documents* or *Selected documents*)
   - **Main Workspace Tabs / Split View**:
     - **Chat View** (default):
       - Built with shadcn chat primitives (`MessageScroller`, `MessageScrollerContent`, `MessageScrollerButton`, `Message`, `Bubble`, `Marker`, `Trace`)
       - Empty state with suggested questions pulled automatically from the user's ready documents!
       - Streaming assistant responses with Markdown + GFM table support and clickable inline citation chips (`[1]`, `[2]`)
       - Confidence indicator badge (`High confidence`, `Medium`, `Insufficient evidence`) so users immediately see when answers are uncertain or refused
       - Composer bar (`InputGroup` / `Textarea`) showing active document scope chips + submit/stop button
     - **Documents Manager View / Drawer**:
       - Drag-and-drop / file picker upload (`usePostApiDocuments`) supporting PDF, DOCX, TXT, MD, CSV with upload progress and auto-polling while `status === 'processing'`
       - Document card/table showing filename, active version (`v1`, `v2`), page count, upload date, **Auto-Summary + Key Topics + Suggested Questions** ("Ask this" one-click sends question straight to chat!)
       - **Upload New Version** action (`usePostApiDocumentsIdVersions`) + **Version History** modal/tab showing superseded versions clearly marked inactive
       - **Hard Delete** confirmation `AlertDialog` (`useDeleteApiDocumentsId`) stating clearly that all versions, indexed chunks, embeddings, and source files will be permanently erased
   - **Right Citation & Document Inspector Sheet/Panel**:
     - Clicking any `[1]` citation chip opens the **Source Inspector** showing:
       - Document title + active version (`v2`) + page number (`Page 14`) + section title + match type (`Table` / `Text`)
       - Verbatim extracted chunk text (rendered cleanly including Markdown tables!)
       - Button to view surrounding chunks or download/open the original file (`GET /api/documents/:id/versions/:versionId/file`)

---

## 5. Verification Plan (Before PR Merge)

1. Zero direct `fetch('/api/...')` calls inside `apps/web/app` or `apps/web/components` (all API calls routed through `@repo/ui-clients`).
2. `bun run check-types --filter=web` and `bun run lint --filter=web` pass with zero errors.
3. `bun run build --filter=web` (Next.js production build) succeeds cleanly.
4. Both Landing Page PR and Frontend App PR pass code review and shadcn/design checks before merging to `main`.
