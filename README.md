# آيريس ستور — Iris store

Arabic (RTL) accessories shop for Baghdad with an owner admin panel. React 19 + Vite + TypeScript frontend; production backend is a small PHP API (no database — data are files under `api/data`). Cash on delivery only. It runs on shared PHP hosting or on AWS (one CloudFormation stack, hardened containers).

## Documents

| For | File |
| --- | --- |
| Launching on the owner's own domain and hosting (developer) | [docs/DEPLOYMENT-RUNBOOK.md](docs/DEPLOYMENT-RUNBOOK.md) |
| Deploying on AWS (CloudFormation, containers, backups, alarms, rollback) | [docs/AWS-DEPLOYMENT.md](docs/AWS-DEPLOYMENT.md) |
| Ready-to-paste prompts for each stage | [docs/PROMPTS.md](docs/PROMPTS.md) |
| Test results, findings, residual risks | [docs/SECURITY-REPORT.md](docs/SECURITY-REPORT.md) |
| Owner handover sheet (Arabic) | [docs/HANDOVER-AR.md](docs/HANDOVER-AR.md) |
| Day-to-day hosting manual (Arabic) | [DEPLOY.md](DEPLOY.md) |
| Netlify preview (not for production) | [NETLIFY.md](NETLIFY.md) |

## Install and run locally

Requirements: Node.js 24 (22.18+ works), npm, and Google Chrome for the browser QA scripts. Docker is needed only for the AWS container tests.

```bash
npm ci
```

```bash
npm run dev
```

The dev server (http://127.0.0.1:5173) serves the shop and a file-backed copy of the API (`server/dev-api.ts`, data in `.dev-data/`, uploads in `public/uploads/`, both git-ignored). Admin: `/admin/login`, user `owner`, password `Iris-Dev-2026` (override with `IRIS_DEV_USER` / `IRIS_DEV_PASSWORD`). `IRIS_IG_FAKE=1 npm run dev` replaces Instagram with the local fixture `scripts/qa/fixtures/instagram.json`.

## Commands

```bash
npm run check        # types, icon font, dead CSS
npm test             # unit tests (security and business rules) + API contract on the TypeScript core
npm run package      # PHP hosting: release/iris-store-hosting.zip (first install) + release/iris-store-update.zip (updates, no api/config.php); IRIS_SITE_URL=https://domain for production; checks its own output
npm run package:verify  # re-checks release/: no runtime data or secrets, CSP matches index.html, permissions 644/755
npm run package:aws  # release/iris-store-aws.tar.gz: the same site as a hardened container bundle for AWS
node scripts/qa/aws-stack.mjs   # after package:aws — runs the AWS containers locally and every HTTP/browser suite
```

QA scripts live in `scripts/qa/` (unit, contract, purchase and owner flows, route sweep, SEO check, security scan, AWS stack); which ones are safe on the live shop is listed in the runbook. CI (`.github/workflows/ci.yml`) runs all of them on every pull request.

## Environment variables

None are needed for `npm run dev`. Nothing secret is ever built into the browser bundle (only `VITE_*` variables reach it, and none of them is secret).

| Variable | Used by | Meaning |
| --- | --- | --- |
| `IRIS_SITE_URL` | `npm run package`; the AWS container | Final address, e.g. `https://irisstore.com`. Empty = indexing switched off on purpose (every page `noindex`, robots.txt disallows all) — the right setting for any test copy. On AWS it is set from the stack's `Stage` and `DomainName`. |
| `IRIS_FORCE_HTTPS` | `npm run package` | `1`/`0`: HTTP→HTTPS redirect in `.htaccess` (default: on when `IRIS_SITE_URL` is https). |
| `IRIS_ADMIN_USER`, `IRIS_ADMIN_PASSWORD` | `npm run package` (written into `api/config.php`); Netlify function | First owner login. The password must pass the shop's password rules or admin login is refused; the owner changes it in the panel, after which it is stored hashed. On AWS the first password comes from SSM Parameter Store instead (see the AWS guide). |
| `IRIS_ADMIN_PASSWORD_FILE`, `IRIS_ADMIN_NAME`, `IRIS_NOTIFY_EMAIL` | AWS container (`deploy/aws/config.php`) | Set by `host/deploy.sh`; not used elsewhere. |
| `IRIS_DEV_USER`, `IRIS_DEV_PASSWORD`, `IRIS_IG_FAKE` | dev server | See above. |
| `VITE_DEMO` | build modes `demo` / `netlify` | `1` = browser-only demo; `auto` = Netlify preview. Unset in production. |
| `VITE_API_BASE` | build | API prefix (default `/api`). |
| `CHROME_PATH` | QA scripts | Chrome binary (default: the Windows install path). |

Shared hosting reads its settings from `api/config.php` (owner login, `site_url`, `trusted_ip_header`, `notify_email`); see [DEPLOY.md](DEPLOY.md).

## Data, backups and moving the shop

There is no database and no migrations. Everything the shop stores is under `api/data/` (JSON files guarded by a PHP first line and denied by the web server: `catalog.php`, `orders.php`, `users.php`, `auth.php`, `instagram.php`, sessions, rate-limit counters, automatic catalog backups) plus `uploads/` (photos, videos, fonts). The starter catalog ships as `api/data/catalog.seed.json` and is used until the owner saves a catalog. Moving the shop means copying those two folders (and `api/config.php`) to the new host. Updating a live shop on shared hosting means extracting `iris-store-update.zip`, which contains no `api/config.php`, no data and no uploads, so nothing the owner has can be overwritten (never extract `iris-store-hosting.zip` over a live shop); then select the PHP version again, because the update replaces `.htaccess`, where cPanel keeps that choice. Namecheap/cPanel steps: [docs/DEPLOYMENT-RUNBOOK.md](docs/DEPLOYMENT-RUNBOOK.md) section Q. Backups and restores: [DEPLOY.md](DEPLOY.md) (shared hosting) and [docs/AWS-DEPLOYMENT.md](docs/AWS-DEPLOYMENT.md) §7 (AWS: daily snapshots and S3 archive).

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Admin login says «لم تُضبط كلمة مرور المالك بعد» (503) | No owner password, or one that fails the rules (under 8 characters, common, contains the login name). Set a strong one in `api/config.php`, or in the SSM parameter on AWS and run `iris-deploy`. |
| «محاولات كثيرة خاطئة» (429) on login | 8 failed attempts from one address or 20 on one account in 15 minutes. Wait 15 minutes; on shared hosting behind Cloudflare set `trusted_ip_header` so visitors are not counted as one address. |
| Every page blank, console shows a CSP error for an inline script | `index.html` was edited after packaging (the CSP allows the boot script by its hash). Re-run `npm run package` and upload again; never edit `index.html` on the host. |
| «مجلد البيانات api/data غير قابل للكتابة» | Folder permissions: `api/data` and `uploads` must be writable by PHP (755 on shared hosting; on AWS `host/deploy.sh` sets them). |
| The site is not in Google | `site_url` / `IRIS_SITE_URL` empty (intentional `noindex`), or an AWS stack created with `Stage=staging`. |
| Admin home shows a red PHP notice | The host runs a PHP without the PHP2Shell fix; see [docs/SECURITY-REPORT.md](docs/SECURITY-REPORT.md) §4. If it appeared right after an update, the update replaced `.htaccess`, where cPanel keeps the PHP choice: select the PHP version again. |
| `?r=health` shows `"config":false` | `api/config.php` is missing (the update package was used on a new host). Take that one file from `iris-store-hosting.zip` and edit it. |
| AWS: HTTPS not working after deploy | DNS A records not pointing at the Elastic IP yet; Caddy retries the certificate automatically once they do. Logs: CloudWatch `/iris-store/<stack>`. |

## Architecture notes

- One API contract, three implementations: `server/api` (PHP, production), `server/core` (TypeScript, Netlify and dev server), `src/lib/demoApi.ts` (browser demo).
- Customer accounts are not implemented on the server by design: «حسابي» shows what this device holds (orders placed from it, wishlist, cart). Customers track orders with the order number and phone. Payment is cash on delivery only; there is no payment or courier integration.
- Page metadata exists in `src/lib/seo.ts` (browser) and `server/api/inc/seo.php` (server, for crawlers and link previews that do not run JavaScript); `scripts/qa/seo-check.mjs` checks they agree.
- Security headers and the CSP are generated by `scripts/deploy/csp.mjs` into `.htaccess` at packaging time. There are no external script origins.
- Design mock-ups from the Stitch phase live in `src/routes.mockups.tsx` and are development-only.
- Owner analytics are real: `/admin/dashboard` (sales, orders, charts, top products, categories, governorates, coupons), `/admin/customers` (grouped by phone from orders) and `/admin/inventory` (catalog stock) are computed in `src/lib/analytics.ts` from the store's own orders and catalog, owner session only. Profit, expenses, suppliers and visitor counts are not recorded by the shop, so they show no number rather than an estimate.
