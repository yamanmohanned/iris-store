# syntax=docker/dockerfile:1
# NestJS API (+ Prisma migration and seed commands). Build context: the repository root.
#   docker build -f infrastructure/docker/api.Dockerfile -t iris-api .
# Node.js 26 "Lithium" is the current Active LTS line; the digest pins the exact image (Dependabot proposes updates).
# The image is written out in every FROM line (not through a variable) so that linters and Dependabot can read it.
FROM node:26-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS base
ENV PNPM_HOME=/pnpm CI=true npm_config_store_dir=/pnpm/store
ENV PATH=$PNPM_HOME:$PATH
# Node.js 25+ no longer ships Corepack, so pnpm is installed explicitly (keep in step with "packageManager" in package.json)
ARG PNPM_VERSION=12.29.0
RUN npm install --global --no-audit --no-fund "pnpm@${PNPM_VERSION}"
WORKDIR /repo

# manifests only: this layer is reused until a dependency changes
FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/config packages/config
COPY packages/database/package.json packages/database/
COPY packages/shared/package.json packages/shared/

FROM manifests AS build
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --filter "@iris/api..." --filter .
COPY prisma.config.ts ./
COPY prisma prisma
COPY packages packages
COPY apps/api apps/api
RUN pnpm run db:generate \
 && pnpm --filter @iris/shared run build:lib \
 && pnpm --filter @iris/database run build:lib \
 && pnpm --filter @iris/api run build

# production dependencies only (the root importer contributes the Prisma CLI used by `migrate deploy`)
FROM manifests AS prod-deps
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --prod --filter "@iris/api..." --filter .

FROM node:26-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS runtime
ENV NODE_ENV=production \
    API_PORT=4000 \
    UPLOAD_DIR=/data/uploads
WORKDIR /app
COPY --from=manifests /repo/package.json /repo/pnpm-workspace.yaml ./
COPY --from=prod-deps /repo/node_modules ./node_modules
COPY --from=prod-deps /repo/apps/api/node_modules ./apps/api/node_modules
COPY --from=prod-deps /repo/packages/database/node_modules ./packages/database/node_modules
COPY --from=prod-deps /repo/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=manifests /repo/apps/api/package.json ./apps/api/
COPY --from=manifests /repo/packages/database/package.json ./packages/database/
COPY --from=manifests /repo/packages/shared/package.json ./packages/shared/
COPY --from=build /repo/apps/api/dist ./apps/api/dist
COPY --from=build /repo/packages/database/dist ./packages/database/dist
COPY --from=build /repo/packages/shared/dist ./packages/shared/dist
COPY --from=build /repo/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=build /repo/prisma/migrations ./prisma/migrations
COPY --from=build /repo/prisma.config.ts ./prisma.config.ts
# one-time import of the previous store's data (docs/MIGRATION-REPORT.md); runs from this image, never at startup
COPY scripts/migration/import-legacy.mjs ./scripts/migration/import-legacy.mjs
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
EXPOSE 4000
# the Compose file defines the health check; this one covers plain `docker run`
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4000/api/v1/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "apps/api/dist/main.js"]
