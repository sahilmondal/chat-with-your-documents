# DocLens API — multi-stage build (Dokploy-ready). Build from the repo root:
#   docker build -f apps/api/Dockerfile .

FROM oven/bun:1.4.5 AS build
WORKDIR /app

# Install workspace deps first for layer caching.
COPY package.json bun.lock turbo.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/common/package.json ./packages/common/package.json
COPY packages/providers/package.json ./packages/providers/package.json
COPY packages/ui-clients/package.json ./packages/ui-clients/package.json
COPY packages/typescript-config/package.json ./packages/typescript-config/package.json
COPY packages/eslint-config/package.json ./packages/eslint-config/package.json
RUN bun install --frozen-lockfile

COPY . .
RUN bun --filter @repo/common build && \
    bun --filter @repo/providers build && \
    bun --filter api build && \
    bun --filter api openapi:generate

FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
ENV UPLOAD_DIR=/app/uploads

COPY --from=build /app ./
RUN mkdir -p /app/uploads && rm -rf apps/web packages/ui-clients apps/api/tests apps/api/coverage .turbo

EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3001)+'/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "apps/api/dist/server.js"]
