# Development guide

## Requirements

- Node.js 24.11 or newer (26 LTS is the target, see `.nvmrc`)
- pnpm 12: `npm install --global pnpm@12.29.0`
- Docker is optional in development
- For the browser tests: Google Chrome or Microsoft Edge (`E2E_BROWSER=chrome` or `msedge`)

## Start

```powershell
pnpm install
```

```powershell
pnpm dev
```

`pnpm dev` starts PostgreSQL on port 5439 (embedded, data in `.data/`), applies migrations, seeds an empty database, then runs the API (port 4000) and the web app (port 3000). Uploads go to `.data/uploads`; a development `APP_SECRET` is generated into `.data/dev-secret`.

To use your own database instead, set `DATABASE_URL` in `.env`, or run the one from Docker:

```powershell
docker compose -f docker-compose.dev.yml up -d
```

To run the production build locally:

```powershell
pnpm build
```

```powershell
node scripts/dev.mjs --built
```

## Owner account

On first start the API log prints a setup code. Lost the password later:

```powershell
node apps/api/dist/cli/reset-owner.js
```

(needs `DATABASE_URL`; removes only the owner account and prints a new code).

## Changing things

| Change | Where |
| --- | --- |
| A business rule | `packages/shared`, with a test |
| A request or response | schema in `packages/shared/src/schemas`, controller and service in `apps/api`, then `pnpm docs:api` |
| The database | edit `prisma/schema.prisma`, `pnpm db:migrate:dev --name <what>`, commit the migration; never edit an applied migration |
| A page | `apps/web/src/app` (routes) and `apps/web/src/views` |
| A new icon | use it, then `pnpm --filter @iris/web run icons` |

After changing `packages/shared` or `packages/database` outside `pnpm dev`, rebuild them: `pnpm --filter @iris/shared run build:lib`.

## Before a commit

```powershell
pnpm format:check
```

```powershell
pnpm lint
```

```powershell
pnpm typecheck
```

```powershell
pnpm test
```

See [TESTING-GUIDE.md](TESTING-GUIDE.md) for the rest. Never commit `.env`, `.data/` or `backups/`.

## Dependencies

Versions are locked in `pnpm-lock.yaml`; CI installs with `--frozen-lockfile` and runs `pnpm audit`. A dependency that needs an install script must be listed in `allowBuilds` in `pnpm-workspace.yaml`. Dependabot proposes updates.
