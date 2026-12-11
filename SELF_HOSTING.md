# Self-Hosting Guide

DocLens is split into two stateless/minimal-state services so you can self-host it anywhere: a containerized **Express API** (`apps/api/Dockerfile`) and a **Next.js frontend** (`apps/web`), backed by **PostgreSQL + `pgvector`** and **Cloudflare R2** (or any S3-compatible bucket, with optional local disk fallback).

---

## 1. Architecture Overview

| Component | Recommended Self-Hosting Target | Notes |
|---|---|---|
| **Database** | Any PostgreSQL 16+ with `pgvector` (Docker `pgvector/pgvector:pg16`, managed Postgres, or Supabase) | Schema, `vector` extension, HNSW, and GIN indexes auto-initialize on API boot. |
| **Object Storage** | **Cloudflare R2** or any S3-compatible store (MinIO, AWS S3, Backblaze B2) | Recommended so the API container stays stateless; falls back to local disk volume (`UPLOAD_DIR`) if unconfigured. |
| **Express API** | Any Docker host, VPS, or container PaaS using `apps/api/Dockerfile` | Exposes `GET /api/health` for container healthchecks. |
| **Next.js Web** | Static/SSR hosting (Vercel, Cloudflare/OpenNext, Node container, or VPS behind Nginx/Caddy) | Talks to the API via `NEXT_PUBLIC_API_URL`. |

---

## 2. Database Setup (PostgreSQL + `pgvector`)

Ensure your database has the `vector` extension installed/allowed:
- **Docker**: Use `pgvector/pgvector:pg16` (already configured in `docker-compose.yml`).
- **Managed Postgres (Supabase, Neon, RDS, etc.)**: Enable `pgvector` if your provider restricts `CREATE EXTENSION` for non-superusers, then supply the connection string in `DATABASE_URL`.

---

## 3. Object Storage Setup (Cloudflare R2 Primary / Local Fallback)

### Using Cloudflare R2 (Recommended for Production)
1. Create a private R2 bucket (e.g. `doclens-uploads`) in Cloudflare Dashboard.
2. Create an R2 API Token with **Object Read & Write** permissions scoped to that bucket.
3. Configure the API container environment:
   ```env
   STORAGE_PROVIDER=auto
   S3_BUCKET=doclens-uploads
   S3_ENDPOINT=https://<cloudflare-account-id>.r2.cloudflarestorage.com
   S3_REGION=auto
   S3_ACCESS_KEY_ID=<your-r2-access-key-id>
   S3_SECRET_ACCESS_KEY=<your-r2-secret-access-key>
   # Optional prefix if sharing a bucket across environments:
   S3_PREFIX=prod
   ```
   *(For MinIO or self-hosted S3 gateways that require path-style URLs, set `S3_FORCE_PATH_STYLE=true`.)*

### Falling Back to a Persistent Disk Volume
If you prefer a single-server disk volume instead of object storage, leave `S3_BUCKET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` unset (or set `STORAGE_PROVIDER=local`) and mount a persistent volume at `/app/uploads` (`UPLOAD_DIR=/app/uploads`).

---

## 4. Deploying the Backend API (`apps/api/Dockerfile`)

### Option A: Single-host Docker Compose
1. Copy `.env.example` to `.env` and fill in production values (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `CORS_ORIGIN`, `GOOGLE_GENERATIVE_AI_API_KEY`, and your R2 credentials or local volume).
2. Run:
   ```sh
   docker compose up --build -d
   ```

### Option B: Any Container Host / PaaS / VPS
Build from the **repository root** (so workspace packages `@repo/common` and `@repo/providers` are included):

```sh
docker build -f apps/api/Dockerfile -t doclens-api:latest .
docker run -d \
  --name doclens-api \
  -p 3001:3001 \
  -e PORT=3001 \
  -e DATABASE_URL="postgres://..." \
  -e BETTER_AUTH_SECRET="<32+ char random secret>" \
  -e BETTER_AUTH_URL="https://api.yourdomain.com" \
  -e CORS_ORIGIN="https://app.yourdomain.com" \
  -e GOOGLE_GENERATIVE_AI_API_KEY="<your-gemini-key>" \
  -e S3_BUCKET="doclens-uploads" \
  -e S3_ENDPOINT="https://<account-id>.r2.cloudflarestorage.com" \
  -e S3_REGION="auto" \
  -e S3_ACCESS_KEY_ID="<key>" \
  -e S3_SECRET_ACCESS_KEY="<secret>" \
  doclens-api:latest
```

---

## 5. Reverse Proxy, HTTPS, and Cross-Origin Auth

If your frontend (`https://app.yourdomain.com`) and API (`https://api.yourdomain.com`) are on different domains:
1. Terminate TLS at your reverse proxy (Caddy, Nginx, Traefik, Cloudflare Tunnel, etc.) and forward `X-Forwarded-Proto: https` (Express has `trust proxy` enabled).
2. Set `BETTER_AUTH_URL=https://api.yourdomain.com` (using `https://` automatically enables `SameSite=None; Secure` session cookies in Better Auth, and the `bearer` plugin exposes `set-auth-token` for browsers that block third-party cookies).
3. Set `CORS_ORIGIN=https://app.yourdomain.com` (comma-separated if multiple origins are needed).
4. Ensure your reverse proxy does **not** buffer SSE responses on `POST /api/chat/sessions/:id/messages` (for Nginx, set `proxy_buffering off;`).

---

## 6. Deploying the Frontend (`apps/web`)

- **Vercel / PaaS**: Point the project root to `apps/web` (or configure monorepo build `turbo run build --filter=web`) and set:
  ```env
  NEXT_PUBLIC_API_URL=https://api.yourdomain.com
  ```
- **Self-hosted Node.js**:
  ```sh
  bun install --frozen-lockfile
  NEXT_PUBLIC_API_URL=https://api.yourdomain.com bun run build --filter=web
  bun run --filter web start
  ```

---

## 7. Post-Deploy Verification

1. `curl https://api.yourdomain.com/api/health` -> returns `{"status":"ok","db":"up"}`.
2. Sign up at `https://app.yourdomain.com/signup`, upload a PDF with tables, verify chunks & summary appear, ask a cited question, upload a `v2` file to confirm `v1` is superseded, and delete the document to confirm hard deletion from Postgres and R2/storage.
