# Build context must be the REPOSITORY ROOT:
#   docker build -f backend/Dockerfile -t iris-store-node .
# Stage 1 builds the storefront (unchanged frontend), stage 2 compiles the backend.
FROM node:22-slim AS web
WORKDIR /repo
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim AS api
WORKDIR /repo/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 \
    IRIS_DATA_DIR=/data/data IRIS_UPLOADS_DIR=/data/uploads IRIS_WEB_DIR=/app/web
WORKDIR /app
COPY --from=api /repo/backend/node_modules ./node_modules
COPY --from=api /repo/backend/dist ./dist
COPY --from=api /repo/backend/package.json ./
COPY --from=web /repo/dist ./web
RUN mkdir -p /data && chown -R node:node /data /app
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# A single process: the document store serialises writes with an in-process lock.
CMD ["node", "dist/src/main.js"]
