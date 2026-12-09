# Iris Store — NestJS backend

A Node.js + TypeScript + NestJS (Express adapter) re-implementation of the PHP backend in `server/api/`.
It exposes the **same HTTP contract** (including the legacy `/api/index.php?r=<route>` URLs the frontend uses),
reads and writes the **same guarded-JSON data files**, and serves the **unchanged** built storefront.
The PHP code stays in place as the reference; nothing outside `backend/` and `docs/migration/` was modified.

> Status and evidence: see [`docs/migration/`](../docs/migration) — `FEATURE_PARITY_REPORT.md` (what is verified and what is not),
> `TEST_RESULTS.md` (actual numbers), `MIGRATION_REPORT.md`, `SECURITY_REPORT.md`, `API_DOCUMENTATION.md`.

## Requirements

* Node.js **22 or newer**
* The storefront built once from the repository root (`npm run build` → `dist/`)

## Run

```powershell
cd backend
npm ci
npm run build                      # compiles to dist/ and copies the seed catalog + SEO config
copy .env.example .env             # then edit: at least IRIS_ADMIN_PASSWORD and IRIS_SITE_URL
node --env-file=.env dist/src/main.js
```

For a throwaway local server with a fake Instagram Graph API (never for production):

```powershell
npm run build
$env:IRIS_IG_FAKE = "1"; node scripts/dev-server.mjs     # http://127.0.0.1:3100, data in backend/storage-dev
```

## Scripts

| Script | What it does |
|---|---|
| `npm run build` | Compile (`tsconfig.build.json`) and copy `src/data/*.json` to `dist/assets/` |
| `npm start` | `node dist/src/main.js` |
| `npm run start:dev` | Recompile on change (`tsc --watch`); run the server separately |
| `npm run typecheck` | `tsc --noEmit` over source and tests |
| `npm test` | Compile and run the unit + integration suites (`node --test`, supertest, in-process app, temp dirs) |
| `npm run contract` | Start a throwaway server and run the repository's own `scripts/qa/api-contract.mjs` against it |

The repository's browser flows (`scripts/qa/flow-purchase.mjs`, `flow-owner-store.mjs`, `flow-admin-features.mjs`)
also run unchanged against this server: start the dev server and pass its URL.

## Configuration

All configuration is environment variables — see [`.env.example`](.env.example) for the full list with comments.
Secrets (owner password, SMTP URL, Instagram token) are never written to source, logs or API responses.

## Layout

```
src/
  main.ts · app.module.ts · app.factory.ts
  config/        environment loading and validation
  common/        Fail/ok envelope, validators (PHP-faithful), HTTP helpers, AccessGuard, exception filter
  storage/       DocumentStore port, FileDocumentStore (guarded JSON, atomic writes), in-process mutex
  rate-limit/    sliding-window limiter
  auth/ users/ catalog/ orders/ uploads/ instagram/ notifications/ system/ health/
  seo/           server-rendered meta, JSON-LD, sitemap.xml, robots.txt, canonical redirect
  static/        storefront serving, security headers/CSP, noindex paths, upload sandbox
test/            *.spec.ts (storage, units, api, security) + support (harness, fake Instagram)
scripts/         copy-assets, dev-server, run-contract
```

Controllers are thin; business rules live in services; every route declares its access level with `@Access(...)`
(`public`, `user`, `owner`, or a permission section + level) and a global guard enforces it.
Errors from anywhere become the same `{ "ok": false, "error": "…" }` envelope the PHP API returns.

## Deploying

Run **one process** (writes are serialised by an in-process lock and rate limits are in memory) behind a reverse proxy that terminates TLS.

* **Docker**: `docker compose -f backend/docker-compose.yml up --build` (from the repository root). *The Dockerfile has not been built or run — no Docker daemon was available while writing it.*
* **VPS / systemd / PM2**: `pm2 start dist/src/main.js --name iris-store --update-env` with the environment set; proxy to `127.0.0.1:PORT`.
  Set `IRIS_TRUSTED_IP_HEADER` to the header your proxy sets (e.g. `x-real-ip`) so rate limits see real client IPs.
* **cPanel "Setup Node.js App" (Passenger)**: point the application root at `backend/`, startup file `dist/src/main.js`.
  *Not tested on Namecheap/cPanel.* If Passenger supplies the port through `PORT`, no extra step is needed.

### Cutting over from the PHP site (data keeps its format)

1. Put the PHP site in maintenance and **back up** `server/api/data/` and the uploads directory.
2. Point `IRIS_DATA_DIR` / `IRIS_UPLOADS_DIR` at those directories (or copy them). No conversion step exists or is needed.
3. Start the Node process; check `/api/health`; sign in as the owner.
4. Known differences at cutover: PHP session files are not portable, so everyone signs in again; rate-limit counters start empty;
   argon2 owner-password hashes are not supported (use a plain password or a bcrypt hash).
5. Rollback: stop Node and start PHP on the same directory. *Reading Node-written files from PHP has not been exercised here (no PHP runtime available) — verify on a copy first.*
