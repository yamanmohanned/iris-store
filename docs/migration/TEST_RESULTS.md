# Test results

Run on 2026-12-09, Windows 10, Node 24.13, backend built from branch `claude/php-nodejs-nestjs-migration-477264` (uncommitted working tree).
Everything below was actually executed; numbers are copied from the runs, not estimated.

## 1. Backend unit and integration suite — `cd backend && npm test`

`node --test` over compiled TypeScript; the app is started in-process with `supertest`, in a fresh temp directory per suite.

| Spec | Tests | Result |
|---|---|---|
| `test/storage.spec.ts` | 8 | pass |
| `test/units.spec.ts` | 12 | pass |
| `test/api.spec.ts` | 32 | pass |
| `test/security.spec.ts` | 23 | pass |
| **Total** | **75** | **75 pass, 0 fail** (~28 s) |

What they cover (each is an assertion on observed behaviour, not on code existing):

* **storage** — reads a file byte-for-byte in the format PHP writes (guard line + pretty JSON); writes the same format; missing/corrupt documents read as absent; path-traversal names rejected; atomic write leaves no temp file and keeps old content on failure; 50 concurrent read-modify-write transactions lose no update; a failed transaction doesn't block the next; backup rotation keeps 3 of 6.
* **units** — PHP `empty()`, ASCII-only case folding, `str`/`int`/`phone`/`slug`/`mediaUrl` validators, password policy, permission cleaning, bcrypt verification of the PHP-manual `$2y$` vector, magic-byte sniffing, image-dimension check, config validation (argon2 refused, bad site URL refused).
* **api** — error envelope, legacy `/api/index.php?r=` URLs, CSRF header and Origin, malformed/oversized bodies; login cookie flags, hashed session storage, uniform wrong-password response, 401 on every protected route; catalog read/save/sanitise/backup; checkout (server-side pricing, cart limits, customer validation, stock reserve/refuse/release/re-reserve, coupon rounding, 3-open-orders cap, tracking privacy + per-phone limit, status validation); staff permissions, suspension, deletion, reserved owner name, weak passwords; uploads (real PNG stored and served with sandbox CSP, PHP/SVG/HTML/fake-JPEG refused, 8 MiB limit); reset (phrase, password, backup file, empty and starter).
* **security** — login throttling per IP, per username across many IPs, no `X-Forwarded-For` bypass without a trusted header, counter cleared on success; SEO pages (noindex lock without domain, 301 to canonical host, canonical, JSON-LD, product/collection pages, sitemap, robots), private-path noindex, dotfile/backup blocking, cache headers, **CSP identical to `scripts/deploy/csp.mjs`** and all of its security headers, legacy URL equivalence; Instagram against the fake Graph API (owner-only connect, token never echoed or stored outside `instagram`, expiry → 409, import writes validated images, SSRF host allow-list); body-type gate; generated robots/sitemap beat static files; gzip; own-password change (policy, unchanged password, other sessions ended, hash stored as `$2y$`); no password in stored documents.

## 2. The repository's own checks, run against the NestJS server

These scripts were written for the PHP site and were run **unchanged** (the only input is the base URL).

| Check | Result |
|---|---|
| `backend$ npm run contract` → `scripts/qa/api-contract.mjs` (login, staff & permissions, catalog merge, uploads, order flow, limits, reset) | **111 passed, 0 failed** (remote mode: the in-process-only checks and Instagram checks are skipped by the script itself) |
| `scripts/qa/security-scan.mjs <url> --owner …` (passive + active: sensitive files, headers/CSP, CORS/CSRF, error leakage, hostile URLs, JS secrets, cookie flags, enumeration, stored XSS in browser, malicious uploads) | **107 passed, 0 failed**; TLS section skipped (plain HTTP) |
| `scripts/qa/seo-check.mjs <url>` (domain not configured) | **155 passed, 0 failed** |
| `scripts/qa/seo-check.mjs <url> <siteUrl>` (domain configured) | **175 passed, 0 failed** |
| `scripts/qa/flow-purchase.mjs` (real Chrome: browse → cart → checkout → success → track; desktop + mobile) | all checks passed |
| `scripts/qa/flow-owner-store.mjs` (real Chrome: owner edits catalog/settings, storefront reflects it) | **26 passed, 0 failed** |
| `scripts/qa/flow-admin-features.mjs` (real Chrome: branding/logo/font upload, staff permissions, Instagram import with fake Graph API, reset) | **28 passed, 0 failed** |

### Defects these checks found in my own port (all fixed, re-run green)

1. The fallback `robots.txt` in the web root shadowed the generated one (no `Sitemap:` line, wrong rules). Static serving now yields to `/robots.txt` and `/sitemap.xml`. Regression test added.
2. JS/CSS were sent uncompressed (Apache `mod_deflate` did that for PHP). Added `compression`. Regression test added.
3. Form-encoded and multipart POSTs counted against the login throttle and reached the parser; the PHP hosting `.htaccess` refuses them with 403 first. Ported as `bodyTypeGate`; no-cookie uploads now answer 403 (PHP/Apache behaviour) instead of 401. Regression tests added.

One of my own first tests (wrong current password on `auth/password`) passed for the wrong reason because it sent the wrong field name (`password` instead of `next`); it now asserts the exact 400 and the "current password" message. Test-writing also confirmed three PHP behaviours worth knowing (so the tests assert them, not my assumptions): the 3-open-orders cap answers **429**, a suspended account's login answers **403**, and `users/save` takes `{ "user": {…} }`.

### Sanity check that the contract suite can fail

Running it with a wrong owner password made the suite abort, i.e. it is not vacuous.

## 3. Dependency audit

`npm audit` (production and dev dependencies, `backend/`): **0 vulnerabilities**.

## 4. Performance smoke test

Single Node process, same machine as the load generator (so these are indicative, not capacity planning), 2000 requests at concurrency 32, seed catalog:

| Endpoint | req/s | p50 | p95 | p99 | errors |
|---|---|---|---|---|---|
| `GET /api/catalog` | 1152 | 23.7 ms | 41.2 ms | 115 ms | 0 |
| `GET /` (SEO-rendered shell) | 1100 | 27.1 ms | 42.2 ms | 62.3 ms | 0 |
| `GET /products/<slug>` | 1199 | 24.7 ms | 40.4 ms | 58.3 ms | 0 |
| `GET /sitemap.xml` | 1799 | 17.0 ms | 24.5 ms | 30.1 ms | 0 |
| `GET /api/health` | 1990 | 15.2 ms | 22.6 ms | 27.5 ms | 0 |

No comparison with the PHP site was made (no PHP runtime here), so no "faster/slower than PHP" claim is made.

## 5. Not executed (and why)

| Not run | Reason |
|---|---|
| Side-by-side run against the real PHP implementation | No PHP runtime on this machine; the Docker daemon was not running. PHP behaviour was taken from reading the PHP source, the repo's contract suite, and spot greps of `server/api/index.php`. |
| PHP reading files written by Node (rollback path) | Same reason. Byte format was matched to the PHP writer by reading it and by a fixture test of the reader; the reverse direction is unproven. |
| Dockerfile / compose build | Docker daemon unavailable. |
| Namecheap / cPanel Passenger deployment | No hosting access. |
| Live SMTP order e-mail | No SMTP credentials; the notifier is off unless configured. Only the "disabled when unset" path ran. |
| Real Instagram Graph API | No token; the same fake fixture used by the repo's PHP QA was used. |
| TLS / HTTPS redirect / HSTS checks | Local runs are plain HTTP. The app is written to send HSTS and the `Secure` cookie flag only when the request is HTTPS (directly or via `X-Forwarded-Proto`), but that path has no test. |
| New GitHub Actions job | Added to `.github/workflows/ci.yml` but never executed on GitHub. |
| Browsers other than Chrome; long-duration/soak load | Not attempted. |
