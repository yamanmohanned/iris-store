# Security report — NestJS backend

Scope: the code in `backend/` as of 2026-12-09. Method: port review against the PHP controls, automated checks (see `TEST_RESULTS.md`), `npm audit`. This is not an independent penetration test.

## Controls carried over from PHP (each has a test)

| Control | Where | Evidence |
|---|---|---|
| Authentication with per-IP (8/15 min) and per-account (20/15 min) throttles, counted before verification; 400 ms delay on failure; equal message for unknown user and wrong password | `auth/auth.service.ts` | security.spec (single IP, many IPs, no XFF bypass, reset on success), api.spec, security-scan enumeration check |
| bcrypt hashes (`$2y$`), PHP-compatible; dummy hash for unknown staff; argon2 refused loudly | `auth/password.service.ts`, `config/app-config.ts` | units.spec (PHP-manual vector), api.spec (stored hash form), security.spec |
| Sessions: random 192-bit token, only SHA-256 stored, 14-day absolute life, `ver` invalidation on password change/suspension/deletion | `auth/session.service.ts` | api.spec (token not on disk), security.spec, api.spec (suspend/delete) |
| Cookie `HttpOnly; SameSite=Strict; Path=/`, `Secure` over HTTPS | `auth.controller.ts` | api.spec, security-scan. The `Secure` branch is untested (no HTTPS in tests) |
| CSRF: `X-Requested-With: iris` + Origin-host match | `common/access.ts` | api.spec, security-scan |
| Authorisation: every API route declares its level with `@Access(...)`; a global guard enforces it. **The guard treats an undecorated handler as public** (the SEO page routes rely on that), so a test asserts that every handler in the API controllers is decorated | `common/access.ts` | api.spec (401/403 matrix), contract |
| Server-side pricing, stock and coupon validation; client prices ignored | `orders/orders.service.ts` | api.spec |
| Input validation/sanitising of catalog, settings, branding, fonts, URLs (no `javascript:`, `//host`, `..`) | `common/validators.ts`, `catalog/catalog-sanitizer.ts` | units.spec, api.spec, security-scan stored-XSS (HTML, JSON-LD, storefront and admin in a browser) |
| Uploads: content sniffing by magic bytes, image must decode, kind must match content, per-type size caps, random server-chosen name, served inert (`nosniff`, `CSP: sandbox`) | `uploads/` | api.spec, security-scan polyglot/SVG/HTML tests |
| Instagram: token never returned or logged, stored only in its own document; host allow-list for media downloads; redirects re-validated; ≤12 media | `instagram/` | security.spec (SSRF allow-list cases, no token leak), flow-admin-features |
| Security headers and a CSP with the hash of the inline boot script, identical to the deploy script | `static/page-headers.ts` | security.spec parity test, security-scan |
| Dotfiles, backups, logs, markdown not served; `X-Powered-By` disabled; no stack traces | `static/web.middleware.ts`, `common/all-exceptions.filter.ts` | security.spec, security-scan |
| Body limits 64 KiB public / 4 MiB panel | `common/http.ts` | api.spec, security-scan (413) |
| Reset needs phrase + owner password + rate limit; writes a backup before wiping | `system/` | api.spec |
| Data files carry the PHP guard line and are created with mode 0640, outside the web root by configuration | `storage/` | storage.spec (format). Directory placement is a deployment responsibility |

## Controls that moved from Apache to Node

`.htaccess` duties re-implemented in the app (R-10): request-type gate (form-encoded refused; multipart only for `upload` with a session cookie), noindex paths, dotfile blocking, upload sandbox, cache policy, security headers, compression, SPA fallback with 404 for `/api`, `/uploads`, `/assets`. The request-type gate was added only after the repository's security scan showed that form/multipart POSTs were consuming the login budget.

## Findings during this work

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Medium | Static `robots.txt` in the web root shadowed the generated one (would have advertised the wrong rules/no sitemap) | Fixed, regression test |
| 2 | Low | Form/multipart POSTs reached the login throttle and body parser (PHP hosting refused them at Apache) | Fixed (`bodyTypeGate`), regression test |
| 3 | Low | No response compression (Apache did it) | Fixed |
| 4 | Info | `GET /api/health` is public and returns `passwordSet`, `siteUrl`, `clientIp` and storage flags. Same as PHP; no secret values | Left as in PHP; consider trimming if the panel does not need them |

No high or critical findings were open at the end. `npm audit`: 0 vulnerabilities (prod and dev).

## Residual risks and limits

* **No TLS in tests.** HSTS, `Secure` cookies and the HTTPS redirect were not exercised. Terminate TLS at a proxy and set `X-Forwarded-Proto`; run `security-scan.mjs https://…` against the real deployment (it includes TLS checks).
* **Client IP behind a proxy.** Without `IRIS_TRUSTED_IP_HEADER` all clients behind the proxy share one IP and one throttle bucket; with it set to a header the client can forge (no proxy stripping it) the per-IP throttle is bypassable (the per-account throttle still holds). Configure it only for a header your proxy overwrites.
* **In-memory limiter**: counters reset on restart; an attacker who can crash the process gains fresh attempts. Single process only.
* **Single-writer data directory.** PHP's file lock and Node's in-process lock don't coordinate; never run both on one directory simultaneously.
* **Session store** is a JSON document rewritten on each login/logout; fine for a handful of admins, not designed for thousands.
* **bcryptjs** (pure JS) is slower than native bcrypt; cost 12 makes each login deliberately slow, which the throttles keep acceptable. Login latency was not benchmarked here.
* **Not tested:** SMTP header-injection handling in order e-mails (inputs are passed to nodemailer as structured fields, not concatenated, but no test sends mail); real Instagram payload variety; very large concurrent upload load.
* **Supply chain:** runtime dependencies are `@nestjs/*`, `reflect-metadata`, `rxjs`, `bcryptjs`, `nodemailer`, `compression`, `express` (pinned to the version Nest's platform package uses). Lockfile committed in `backend/package-lock.json`; CI runs `npm audit --audit-level=high` (unexecuted on GitHub so far).
* **Secrets**: none in source or docs; `.env.example` has empty values; `backend/.gitignore` excludes `.env`, `storage/`. The throwaway passwords in the tests are fixtures used only against temp directories.
