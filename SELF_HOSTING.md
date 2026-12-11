# Self-Hosting Guide

DocLens is designed so every layer — **database**, **object storage**, **Redis queue**, **API**, **background worker**, and **frontend** — can be hosted independently on your choice of infrastructure.

---

## 1. Architecture & Component Matrix

| Component | Self-Hosted Option | Managed / Cloud Option |
|---|---|---|
| **PostgreSQL + `pgvector`** | Docker `pgvector/pgvector:pg16` or self-hosted Postgres 16+ | **Supabase Postgres** (Session `:5432` or Transaction Pooler `:6543`), Neon, RDS |
| **Redis (Job Queue)** | Docker `redis:7-alpine` or self-hosted Redis | Upstash Redis, Redis Cloud, ElastiCache *(or omit `REDIS_URL` for inline processing)* |
| **Object Storage** | Local persistent volume (`UPLOAD_DIR`) or MinIO | **Cloudflare R2**, **Supabase Storage (S3)**, AWS S3, Backblaze B2 |
| **Express API + Worker** | Any Docker host, VPS, or container PaaS (`apps/api/Dockerfile`) | Single container (`RUN_WORKER=true`) or separate API (`RUN_WORKER=false`) + Worker (`node apps/api/dist/worker.js`) |
| **Next.js Frontend** | Node/Docker container or static/SSR behind Nginx/Caddy | Vercel, Netlify, Cloudflare/OpenNext |

---

## 2. Database Setup (Self-Hosted PostgreSQL or Supabase)

### Option A: Standard Self-Hosted PostgreSQL + `pgvector`
1. Run PostgreSQL 16+ with the `pgvector` extension installed (for example `pgvector/pgvector:pg16`).
2. Set `DATABASE_URL=postgres://<user>:<password>@<host>:5432/<db>`.
3. On boot (`AUTO_MIGRATE=true` by default), `apps/api/src/db/migrate.ts` automatically ensures `vector` + `pgcrypto` extensions exist and applies pending Drizzle SQL migrations from `apps/api/drizzle/` under a PostgreSQL advisory lock (`pg_advisory_lock`) so concurrent API/worker replicas never race. If you prefer running migrations as a separate deploy step, set `AUTO_MIGRATE=false` and run `bun run db:migrate` (or `node apps/api/dist/db/migrate.js`).

### Option B: Supabase PostgreSQL
1. In **Supabase Dashboard → Database → Extensions**, ensure **`vector`** (`pgvector`) is enabled.
2. Copy either connection string into `DATABASE_URL`:
   - **Session Pooler (`:5432`) or Direct connection**: works out of the box with prepared statements and advisory-locked auto-migrations enabled.
   - **Transaction Pooler (`:6543` / Supavisor)**: automatically supported — `apps/api/src/db/index.ts` detects port `6543` (and `pooler.supabase.com` non-5432 URLs) and disables prepared statements (`prepare: false`). You can also force this explicitly via `DB_PREPARE=false`.
3. If your Supabase DB role lacks `CREATE EXTENSION` privileges, `runMigrations()` verifies `vector` is already present in `pg_extension` and continues cleanly without failing.

---

## 3. Object Storage Setup (R2 / Supabase Storage / S3 / Local Disk)

DocLens uses `STORAGE_PROVIDER=auto` by default: when S3 credentials are provided, it uses S3-compatible object storage as the primary store; otherwise it falls back to local disk (`UPLOAD_DIR`).

### Option A: Cloudflare R2 (Recommended)
1. Create a private R2 bucket (e.g. `doclens-uploads`).
2. Create an R2 API token with **Object Read & Write** permissions for that bucket.
3. Configure:
   ```env
   STORAGE_PROVIDER=auto
   S3_BUCKET=doclens-uploads
   S3_ENDPOINT=https://<cloudflare-account-id>.r2.cloudflarestorage.com
   S3_REGION=auto
   S3_ACCESS_KEY_ID=<r2-access-key-id>
   S3_SECRET_ACCESS_KEY=<r2-secret-access-key>
   S3_FORCE_PATH_STYLE=false
   S3_PREFIX=prod
   ```

### Option B: Supabase Storage (S3 Protocol)
1. Create a **private** bucket in Supabase Storage.
2. Generate **S3 Access Keys** under **Project Settings → Storage → S3 Connection**.
3. Configure:
   ```env
   STORAGE_PROVIDER=auto
   S3_BUCKET=<your-private-bucket>
   S3_ENDPOINT=https://<project-ref>.supabase.co/storage/v1/s3
   S3_REGION=<your-project-region>
   S3_ACCESS_KEY_ID=<supabase-s3-access-key-id>
   S3_SECRET_ACCESS_KEY=<supabase-s3-secret-key>
   S3_FORCE_PATH_STYLE=true
   ```

### Option C: MinIO / Self-Hosted S3
Set `S3_ENDPOINT=https://minio.yourdomain.com`, `S3_REGION=us-east-1`, and `S3_FORCE_PATH_STYLE=true`.

### Option D: Local Persistent Volume Fallback
Leave `S3_BUCKET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` blank (or set `STORAGE_PROVIDER=local`) and mount a persistent volume at `/app/uploads` (`UPLOAD_DIR=/app/uploads`). Note: if you split API and Worker across separate containers, both must share a network/object store (R2/S3/Supabase Storage is strongly recommended over local disk).

---

## 4. Background Job Queue (Redis + BullMQ)

When `REDIS_URL` is set, document uploads are stored in object storage immediately (`status: "processing"`) and queued on BullMQ (`doclens-ingestion`) with exponential backoff retries (`attempts: 3`).

- **Single-container deployment (simplest)**:
  Set `REDIS_URL=redis://...` and keep `RUN_WORKER=true` (the default). The Express server runs the BullMQ worker in-process and drains it gracefully on `SIGTERM`.
- **Separated API + Worker containers (for independent scaling)**:
  - On the **API container**: set `REDIS_URL=redis://...` and `RUN_WORKER=false`.
  - On one or more **Worker containers** (using the same `doclens-api` image): set `REDIS_URL=redis://...`, `DATABASE_URL=...`, `GOOGLE_GENERATIVE_AI_API_KEY=...`, and S3/R2 env vars, and override the container command to:
    ```sh
    node apps/api/dist/worker.js
    ```
- **No Redis mode**:
  Leave `REDIS_URL` unset; uploads are parsed, embedded, and activated inline during the upload request.

---

## 5. Deploying the Backend (`apps/api/Dockerfile`)

### Option A: Full Stack via Docker Compose
1. `cp .env.example .env` and fill in secrets (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `CORS_ORIGIN`, `GOOGLE_GENERATIVE_AI_API_KEY`, and your R2/S3/Supabase settings).
2. `docker compose up --build -d` (starts `postgres` + `redis` + `api`).

### Option B: Standalone Container Build (Any VPS or Container Host)
Build from the **repository root** so workspace packages `@repo/common` and `@repo/providers` are bundled:

```sh
docker build -f apps/api/Dockerfile -t doclens-api:latest .
docker run -d \
  --name doclens-api \
  -p 3001:3001 \
  -e PORT=3001 \
  -e DATABASE_URL="postgres://..." \
  -e REDIS_URL="redis://..." \
  -e RUN_WORKER="true" \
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

## 6. Reverse Proxy, HTTPS, and Cross-Origin Auth

When the frontend (`https://app.yourdomain.com`) and API (`https://api.yourdomain.com`) run on separate origins:
1. Terminate TLS at your reverse proxy (Caddy, Nginx, Traefik, Cloudflare Tunnel, etc.) and forward `X-Forwarded-Proto: https` (Express has `trust proxy` enabled).
2. Set `BETTER_AUTH_URL=https://api.yourdomain.com` (`https://` enables `SameSite=None; Secure` cookies automatically, and Better Auth's `bearer` plugin exposes `set-auth-token` for browsers that block third-party cookies).
3. Set `CORS_ORIGIN=https://app.yourdomain.com` (comma-separated for multiple origins).
4. Disable response buffering for SSE streaming (`POST /api/chat/sessions/:id/messages`) in your proxy (for Nginx: `proxy_buffering off;`).

---

## 7. Deploying the Frontend (`apps/web`)

- **Hosted PaaS (e.g. Vercel)**: Set root directory to `apps/web` (or build command `turbo run build --filter=web`) and set `NEXT_PUBLIC_API_URL=https://api.yourdomain.com`.
- **Self-hosted Node.js**:
  ```sh
  bun install --frozen-lockfile
  NEXT_PUBLIC_API_URL=https://api.yourdomain.com bun run build --filter=web
  bun run --filter web start
  ```

---

## 8. Post-Deploy Verification

1. `curl https://api.yourdomain.com/api/health` -> returns `{"status":"ok","db":"up"}`.
2. Sign up at `https://app.yourdomain.com/signup`, upload a PDF containing tables, confirm it transitions from `Processing` to `Ready` with a summary and suggested questions, ask a cited question, upload a `v2` file to confirm `v1` is superseded, and delete the document to verify hard removal from Postgres and object storage.
