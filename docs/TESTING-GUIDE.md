# Testing guide

## Run

| Command | Covers | Needs |
| --- | --- | --- |
| `pnpm typecheck`, `pnpm lint`, `pnpm format:check` | Static checks | — |
| `pnpm test` | Shared rules, web components, API integration tests against a real PostgreSQL | — (embedded database) |
| `pnpm test:endpoints` | The API tests, then every operation in `docs/openapi.json` must have succeeded at least once | — |
| `pnpm test:migration` | Legacy data import | — |
| `pnpm build` then `pnpm test:e2e` | Browser journey: browse, order, admin sign-in, order handling, stock | Chrome or Edge |
| `pnpm test:seo` (and `node scripts/qa/seo-check.mjs --unconfigured`) | Titles, canonical, sitemap, robots, structured data, server rendering | built app |
| `pnpm test:security` | Headers, CSP, CSRF, CORS, authorisation, XSS, uploads, rate limits, secrets in bundles | built app |

`E2E_BROWSER=msedge` or `chrome` chooses the browser; `E2E_TMP` chooses where throw-away stacks are created. The whole-stack scripts start their own database, API and web server and remove them.

Against a deployed site, passive checks only:

```powershell
node scripts/qa/security-scan.mjs --base https://shop.example.com
```

```powershell
node scripts/qa/seo-check.mjs --base https://shop.example.com --site
```

## Results of the last run (2026-12-12, Windows 10, Node.js 24.13)

### Passed

| Suite | Result |
| --- | --- |
| Type check (all packages), Prettier | clean |
| ESLint | 0 errors, 9 warnings (React compiler hints about state set in effects and refs) |
| Production build | succeeds |
| `pnpm audit` | no known vulnerabilities (after overriding `effect`, see `pnpm-workspace.yaml`) |
| API integration tests | 134 / 134 |
| Endpoint coverage | 41 / 41 operations |
| Shared unit tests | 11 / 11 |
| Web component tests | 21 / 21 |
| Legacy import tests | 8 / 8 |
| End-to-end (servers on UTC, visitor on Baghdad time, as in production) | 29 / 29 |
| Hydration sweep: every public route, desktop and phone, with and without a stored cart | no page errors |
| SEO, indexing on / off | 261 / 261, 221 / 221 |
| Security scan (active, throw-away stack) | 130 / 130 |
| Passive security / SEO modes (`--base`) | 83 / 83, 211 / 211 |
| Icon font and Tailwind class checks | pass |
| `docker compose config` | valid; refuses to start without the required secrets |
| Production layout without containers | production-only dependencies: migrate, seed, API start and import dry run; standalone web server serving pages, assets and `/api` |

### Failed

None in the final run. An intermittent end-to-end failure found on the way was a real defect (the chat widget rendered the clock on the server, which in production would have broken every storefront page load); it is fixed and covered by `apps/web/test/server-render.test.tsx` and the time-zone split above.

### Not executed

| What | Why | How to run it |
| --- | --- | --- |
| Building and starting the container images, Caddy, the backup service | No Docker daemon on the development machine | CI `containers` job, or `docker compose up -d --build` on the server |
| `backup.sh`, `restore.sh`, `deploy.sh`, `rollback.sh` | Need the containers (syntax checked only) | A trial on the server before going live |
| CI workflow itself | Nothing has been pushed | Push the branch |
| Node.js 26 | Local machine has 24 | CI and the images use 26 |
| TLS checks | Need a domain | Security scan with `--base https://…` |

### Needs real accounts

Real SMTP delivery (tests replace the transport), the Instagram Graph API (tests use a stand-in), a real domain and certificate. WhatsApp is click-to-chat links only, so there is nothing to connect. Zain Cash and card payment are not offered.

## The previous suite's 137 checks

The old `api-contract` script passed 137 / 137 against the old API on 2026-12-11, before it was removed. Its checks map to the new tests in `apps/api/test` as follows.

| Old group | Old checks | Now |
| --- | --- | --- |
| Health, first sign-in, CSRF header | 5 | `auth-staff`, `system-security` |
| Staff creation and validation, staff sign-in | 14 | `auth-staff` (team) |
| Permission matrix (roles × endpoints) | 14 | `auth-staff` (matrix, 20 cases) |
| Merge rules: each account changes only its section | 5 | `catalog` |
| Field cleaning, branding, unsafe image paths | 9 | `catalog` |
| Order input rules and the customer order | 6 | `orders` (create) |
| Order tracking | 5 | `orders` (tracking) |
| Order rate limits | 5 | `orders` (limits) |
| Body size limits, security headers | 4 | `system-security` |
| Uploads, serving, sandbox CSP | 11 | `uploads-instagram`, `system-security` |
| Sessions, password change, disabling staff | 16 | `auth-staff` (sessions) |
| Weak passwords, login rate limits (parallel too) | 9 | `auth-staff` |
| Instagram | 11 | `uploads-instagram` |
| Store reset | 14 | `system-security` |
| Test set-up steps counted as checks | 2 | not tests |
| Forced change of the default password | 7 | **removed**: there is no default password; replaced by the setup-code tests |

New tests with no old counterpart: two buyers of the last piece, retried order requests, status changes against stock, analytics against database records, production environment rules, owner recovery from the command line.
