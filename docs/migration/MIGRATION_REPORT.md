# Migration report — PHP → Node.js / NestJS

Date: 2026-12-09 · Branch: `claude/php-nodejs-nestjs-migration-477264` · State: **uncommitted working tree** (`backend/`, `docs/migration/`, one added CI job, one README row). Nothing was pushed.

## What was delivered

A complete NestJS (Express adapter, TypeScript, Node ≥ 22) backend in `backend/` that serves the same HTTP contract as `server/api/*.php`, uses the same data files, and serves the unchanged built storefront. PHP code and the frontend were not modified; PHP stays as the reference and rollback.

| Phase | Deliverable | Where |
|---|---|---|
| Audit & mapping | Audit, feature inventory (28), database analysis, API map, business-logic map, risk register (17) | `MIGRATION_AUDIT.md`, `FEATURE_INVENTORY.md`, `DATABASE_ANALYSIS.md`, `API_AND_ROUTES_MAP.md`, `BUSINESS_LOGIC_MAP.md`, `MIGRATION_RISK_REGISTER.md` |
| Architecture | Modules per domain, DI, global guard, global exception filter, config validation, structured request log, storage port | `backend/src/`, `DECISIONS.md` |
| Data | Format-preserving document store | `DATABASE_MIGRATION_REPORT.md` |
| Backend | 11 feature modules incl. SEO/static/security headers | `backend/src/` |
| Frontend | Preserved, untouched | — |
| Security | Controls ported + gaps closed | `SECURITY_REPORT.md` |
| Tests & parity | 75 own tests; repository's PHP-era suites run against Node | `TEST_RESULTS.md`, `FEATURE_PARITY_REPORT.md` |
| Performance | Smoke measurements | `TEST_RESULTS.md` §4 |
| Docs/ops | README, `.env.example`, Dockerfile, compose, CI job | `backend/`, `.github/workflows/ci.yml` |

## Headline results (all executed on 2026-12-09)

* `npm test` in `backend/`: **75 / 75 pass**.
* Repository's API contract (`scripts/qa/api-contract.mjs`) against the Node server: **111 passed, 0 failed**.
* Repository's security scan (passive + active, stored XSS in a browser, malicious uploads): **107 / 0**.
* Repository's SEO check, domain unset and set: **155 / 0** and **175 / 0**.
* Real-Chrome flows — purchase, owner store editing (26), admin features incl. staff, branding, Instagram (fake API), reset (28): **all pass**.
* `npm audit`: **0 vulnerabilities**.
* Parity: 25 of 28 features migrated and verified at runtime, 2 implemented but not fully verifiable (Instagram against a real account; SMTP), 1 not applicable (PHP-engine status).

## Issues the verification found in the port (fixed)

Static `robots.txt` shadowing the generated one; missing compression; form/multipart POSTs consuming the login throttle (Apache gate not ported at first). Also a weak test of mine that passed for the wrong reason, now strict. Details in `TEST_RESULTS.md`.

## Not done / not verified — read before relying on this

1. **No side-by-side run with the real PHP server** (no PHP runtime; Docker daemon unavailable). PHP behaviour was ported from reading the source and checked through the repo's own suites, not by differential testing.
2. **PHP reading Node-written files** (the rollback path) is unproven; **real production data was never loaded.** Rehearse on a copy (`DATABASE_MIGRATION_REPORT.md`).
3. **Namecheap/cPanel** (Passenger "Setup Node.js App"), **Docker image**, and the **new GitHub Actions job** were never run.
4. **SMTP order e-mails** and **real Instagram** are unverified (external credentials).
5. **HTTPS-specific behaviour** (HSTS, `Secure` cookie, redirect) and **behaviour behind a real reverse proxy** untested.
6. Performance numbers are single-machine smoke tests; no PHP comparison, no soak test.

## Known intentional differences

Sessions re-issued at cutover; in-memory rate limits; argon2 hashes unsupported; one process only; SMTP instead of `mail()`; no PHP-engine fields in `health`/owner profile. See `FEATURE_PARITY_REPORT.md`.

## Suggested next steps

1. Review and commit (`backend/`, `docs/migration/`, CI job).
2. Rehearse cutover on a **copy** of real data and run PHP on that copy afterwards.
3. Run `scripts/qa/security-scan.mjs https://<staging>` and `seo-check.mjs` against a TLS-terminated Node deployment.
4. Provide SMTP and a test Instagram token to close the two "not fully verified" features.
5. Decide whether to retire `server/core` (the earlier TypeScript implementation) now that this backend exists (risk R-15).

## Risk register — final status

See the table in `MIGRATION_RISK_REGISTER.md`: 9 mitigated, 2 accepted, 1 closed (N/A), 1 documented limitation, 1 blocked by credentials, 1 partially verified, 2 open (hosting environment; `server/core` retirement) — some "mitigated" entries carry the untested caveats listed above.
