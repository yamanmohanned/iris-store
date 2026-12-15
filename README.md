# Iris Store — آيريس ستور

Arabic (RTL) accessories store with an admin panel: **Next.js** storefront, **NestJS** REST API, **PostgreSQL** through **Prisma**, packaged with **Docker Compose** and served over HTTPS by **Caddy**.

| Layer | Technology |
| --- | --- |
| Web | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, TanStack Query |
| API | NestJS 12, TypeScript, Zod validation, OpenAPI |
| Data | PostgreSQL 18, Prisma 7 (migrations and seed) |
| Shared | Zod schemas and business rules used by both sides (`packages/shared`) |
| Runtime | Node.js 26 LTS (24.11 or newer works), pnpm 12 workspaces |
| Production | Docker Compose, Caddy, nightly backups |

## Quick start (development)

Needs Node.js 24.11+ and pnpm 12 (`npm install --global pnpm@12.29.0`). No database to install: an embedded PostgreSQL is started for you.

```powershell
pnpm install
```

```powershell
pnpm dev
```

Store: <http://localhost:3000> · Admin: <http://localhost:3000/admin> · API: <http://127.0.0.1:4000/api/v1>.
On first start the console prints a **setup code**; open `/admin/login`, enter it and choose your own username and password. There is no default password.

## Production

```powershell
docker compose up -d --build
```

after creating `.env` from [.env.example](.env.example). Full instructions, including a step-by-step Namecheap domain and DigitalOcean server setup: [docs/DEPLOYMENT-GUIDE.md](docs/DEPLOYMENT-GUIDE.md). This application **cannot run on PHP shared hosting**; it needs a server that can run Docker (or Node.js plus PostgreSQL).

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Database, migrations, seed, API and web with reload |
| `pnpm build` | Production build of every package |
| `pnpm test` | Unit, component and API integration tests |
| `pnpm test:migration` | Legacy data import tests |
| `pnpm test:endpoints` | API tests again, then proof that every documented endpoint succeeded |
| `pnpm test:e2e` | Browser journey against a throw-away stack |
| `pnpm test:seo` / `pnpm test:security` | SEO and security checks |
| `pnpm typecheck` / `pnpm lint` / `pnpm format:check` | Static checks |
| `pnpm db:migrate:dev` / `pnpm db:migrate` / `pnpm db:seed` | Create a migration / apply migrations / seed an empty database |
| `pnpm docs:api` | Regenerate the OpenAPI document and endpoint tables |
| `pnpm migrate:legacy` | Import data from the previous store |

## Layout

```
apps/web          Next.js storefront and admin panel
apps/api          NestJS API
packages/shared   schemas, types and business rules (prices, stock, permissions, analytics…)
packages/database Prisma client, catalog reading/writing, starter catalog
packages/config   shared TypeScript configuration
prisma/           schema, migrations, seed
infrastructure/   Dockerfiles, Caddyfile, backup / restore / deploy / rollback scripts
scripts/          dev runner, QA scripts, legacy import
docs/             documentation
```

Tests live next to what they test (`apps/*/test`, `packages/shared/test`, `scripts/**/*.test.mjs`); whole-stack checks are in `scripts/qa`.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) · [Database schema](docs/DATABASE-SCHEMA.md) · [API](docs/API-DOCUMENTATION.md)
- [Development](docs/DEVELOPMENT-GUIDE.md) · [Deployment](docs/DEPLOYMENT-GUIDE.md) · [Environment variables](docs/ENVIRONMENT-VARIABLES.md)
- [Testing](docs/TESTING-GUIDE.md) · [Migration report](docs/MIGRATION-REPORT.md)
- [دليل صاحب المتجر](docs/OWNER-GUIDE-AR.md)
