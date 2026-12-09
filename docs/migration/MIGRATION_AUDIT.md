# Migration audit — PHP → Node.js / NestJS

Status: **Stage 1–2 complete** (audit based on reading every backend source file; nothing below is assumed).
Audited at commit `340551f` on branch `claude/php-nodejs-nestjs-migration-477264`.

## 1. What the project actually is

"Iris Store" (آيريس ستور) is an Arabic/RTL jewellery & accessories storefront plus an owner/staff admin panel.

| Layer | Technology | Location |
|---|---|---|
| Frontend | React 19 + react-router 8 + Tailwind 3, built by Vite 8 into `dist/` (single-page app) | `src/`, `public/`, `index.html` |
| **Production backend (the reference)** | **PHP ≥ 7.2, one entry file `server/api/index.php` + `lib.php` + `inc/*.php`**, deployed to cPanel shared hosting (Apache/LiteSpeed) or an AWS container (Apache+PHP behind Caddy) | `server/api/`, `server/hosting/`, `deploy/aws/` |
| Second backend (non-production) | TypeScript "core" re-implementing the same contract for Netlify Functions and the Vite dev server | `server/core/`, `server/dev-api.ts`, `netlify/functions/api.mts` |
| Browser-only demo | `src/lib/demoApi.ts` (localStorage), used only for the static Netlify trial | `src/lib/demoApi.ts` |

The PHP implementation is the authoritative reference (it is what the owner deploys; the TS core's own header comments say "same contract as `server/api/index.php`").

## 2. The most important finding: there is no SQL database

The task statement assumes a database schema to preserve. **The PHP application has none.** There is no MySQL/SQLite/PDO/`mysqli` anywhere (verified: no `PDO`, `mysqli`, `.sql` or ORM in `server/`). All state is stored as JSON documents in `server/api/data/<name>.php` files:

* each file begins with the guard line `<?php http_response_code(404); exit; ?>\n` so a web server that ignores `.htaccess` still never discloses it;
* writes are atomic (temp file + rename) under one global exclusive `flock` on `data/.lock`;
* `data/.htaccess` additionally denies all web access.

Consequences for the migration (see `DATABASE_ANALYSIS.md` for detail and `DECISIONS.md` ADR-002):

* "Preserve table names / columns / FKs / indexes" has no literal meaning; what must be preserved is the **JSON document model** and the on-disk format, so existing owner data can be adopted unchanged.
* Introducing Prisma + a new SQL engine would be exactly the "unnecessary database redesign" the brief forbids, and would add a data-migration step and a new hosting requirement (cPanel Node apps have no managed SQL by default).
* The NestJS backend therefore uses a **repository layer over a `DocumentStore`** whose default implementation reads and writes the *identical* guarded-JSON files. A SQL implementation can be dropped in behind the same interface later.

## 3. Inventory summary

Backend source read in full (line counts):

| File | Lines | Responsibility |
|---|---|---|
| `server/api/index.php` | 950 | router (`?r=` dispatch), health, catalog get/save + cleaning, login/logout/me/password, orders create/list/status/track, owner e-mail |
| `server/api/lib.php` | 423 | JSON helpers, same-origin check, guarded file store, lock, backups, sessions, client IP, rate limit, validators (`iris_str/int/image/slug/phone`) |
| `server/api/inc/users.php` | 357 | permission model, password policy, current-user resolution, staff CRUD (owner only) |
| `server/api/inc/media.php` | 309 | upload (magic-byte sniffing), HTTPS fetch with host allow-list, upload purge |
| `server/api/inc/instagram.php` | 233 | Instagram Graph API v25.0 import: connect, status, media list, per-post download, token refresh |
| `server/api/inc/reset.php` | 78 | owner-only store reset (+ backup) |
| `server/api/inc/seo.php` | 548 | server-rendered meta/OG/JSON-LD/noscript for crawlers, `sitemap.xml`, `robots.txt`, canonical-host redirect |
| `server/api/config.php` | 40 | owner credentials, `site_url`, `trusted_ip_header`, `notify_email`, shipping defaults |
| `server/hosting/.htaccess` | – | URL rewriting (SEO pages, SPA fallback), security headers, caching, noindex paths, upload-type filtering |
| `server/hosting/uploads/.htaccess` | – | uploaded files served inert (`sandbox` CSP, no scripts) |
| `deploy/aws/*` | – | Docker/Caddy/Apache/CloudFormation deployment of the PHP stack |

Frontend files (185 in `src/`, 295 in `public/`) were inspected for **how they talk to the backend**: every call goes through `src/lib/api.ts` → `GET|POST /api/index.php?r=<route>` with header `X-Requested-With: iris`, cookies `credentials: same-origin`. Typed wrappers are in `src/lib/adminApi.ts`; permissions in `src/lib/permissions.ts`.

## 4. Things that are *not* present (checked, so not invented)

* **No scheduled tasks / cron / queue workers.** Instagram token refresh is lazy (on the next media request if older than 7 days); rate-limit pruning and session GC happen inline.
* **No customer accounts.** Customers are anonymous; "my account" pages are client-side. Only owner/staff authenticate.
* **No password-reset-by-email flow.** The owner resets by editing `config.php`; staff passwords are reset by the owner via the staff screen.
* **No payment integration.** Only cash-on-delivery (`payment` must equal `cod`).
* **E-mail:** one outbound mail, the owner notification via PHP `mail()` when `notify_email` is set.
* **External HTTP:** Instagram Graph API + download of media from `*.cdninstagram.com` / `*.fbcdn.net` only.
* No image processing/resizing server-side (only `getimagesize` validation).

## 5. Runtime/ops details that matter

* Sessions: PHP native sessions, cookie `IRISADMIN`, 14 days, `HttpOnly`, `SameSite=Strict`, `Secure` when HTTPS; session stores `{uid, ver, since}`; absolute 14-day cap; `ver` invalidates sessions on password change / deactivation.
* CSRF: every state-changing or admin request must carry `X-Requested-With: iris`, and an `Origin` header (if present) must match the host.
* Body limits: 4 MiB admin routes, 64 KiB public routes. Upload limits: image 8 MiB, font 5 MiB, video 40 MiB.
* Security headers on API responses: `nosniff`, `X-Frame-Options: DENY`, restrictive CSP, CORP same-origin, `Referrer-Policy: same-origin`, `no-store`, `X-Robots-Tag: noindex`.
* Config via `api/config.php` (PHP array), not environment variables.

## 6. Parallel implementation and known divergences (TS core vs PHP)

The TS core is useful as a second reading of the contract but is **not** identical to PHP. Where they differ, PHP wins in the migration:

| Topic | PHP (reference) | TS core |
|---|---|---|
| Password hashing | `password_hash` (bcrypt `$2y$`) | scrypt |
| Session lifetime | 14 days absolute | 12 hours |
| Default owner password | none: login refused (503) until `config.php` has a strong password | `demo1234` + `mustChangePassword` |
| Rate limiter | sliding window of timestamps | fixed-window counter |
| Concurrency | global `flock` | per-key promise queue only for rate limits |
| `runtime` (PHP fix status) in owner profile | present | absent |
| SEO pages / sitemap / robots | present (`seo.php`) | **absent** |

## 7. Migration approach (summary — see `MIGRATION_REPORT.md` for outcome)

1. New isolated `backend/` NestJS (Express adapter) project; original `server/` (PHP and TS core) is **untouched**.
2. Same HTTP contract (`/api/index.php?r=…` accepted through a thin compatibility rewrite, plus clean `/api/<route>` paths), so the React frontend runs **unchanged**.
3. Same on-disk document format, so an existing `api/data` directory is adopted as-is.
4. Port PHP business rules function-by-function; verify with the repo's existing contract suite (`scripts/qa/api-contract.mjs`, which can target any server over HTTP) and the existing Playwright browser flows, plus new backend unit/integration tests.
