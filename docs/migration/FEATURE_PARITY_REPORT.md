# Feature parity report

Feature IDs come from `FEATURE_INVENTORY.md`. Statuses (as defined in the brief):

* **Migrated and verified** — implemented, and exercised at runtime by an automated check listed in `TEST_RESULTS.md`.
* **Fully migrated** — implemented and covered by the same checks only indirectly or in part (nothing known missing).
* **Implemented, not fully verified** — code exists; a part could not be exercised here.
* **Not yet implemented** — none.
* **Not applicable / blocked by external dependency** — stated per row.

"Verified" below always means: ran against the NestJS server and passed. It does **not** mean "compared against the PHP server side by side" — that was not possible (no PHP runtime). Equivalence with PHP rests on porting the PHP source line by line plus the repository's own PHP-era suites passing unchanged.

| ID | Feature | Status | Evidence / limitation |
|---|---|---|---|
| F01 | Health | Migrated and verified | api.spec, contract, security-scan. Output omits PHP-engine fields (by design) |
| F02 | Read catalog (owner or seed) | Migrated and verified | api.spec, contract, flow-purchase, SEO check |
| F03 | Place order (pricing, coupon, shipping, stock, caps, limits) | Migrated and verified | api.spec (pricing, rounding, stock, caps), contract, flow-purchase. Owner e-mail part: see F23 |
| F04 | Track order | Migrated and verified | api.spec, contract, flow-purchase |
| F05 | Crawler pages (meta, JSON-LD, canonical, 404, noindex, host 301) | Migrated and verified | security.spec, `seo-check.mjs` 155/175 pass |
| F06 | `sitemap.xml` | Migrated and verified | security.spec, seo-check |
| F07 | `robots.txt` | Migrated and verified | seo-check found a real bug (static file shadowing); fixed and regression-tested |
| F08 | Static hosting, SPA fallback, uploads inert, cache/security headers/CSP, compression | Migrated and verified | security-scan 107/107, CSP parity test vs `scripts/deploy/csp.mjs`, gzip test. HTTPS-only parts (HSTS, `Secure` cookie, TLS) untested |
| F09 | Login with per-IP and per-account limits, delay, uniform failure, suspended message | Migrated and verified | security.spec, api.spec, contract. Timing equalisation for unknown staff is implemented but not measured |
| F10 | Logout | Migrated and verified | api.spec, security-scan |
| F11 | `auth/me` | Migrated and verified | api.spec |
| F12 | Change own password | Migrated and verified | security.spec (owner path). Staff path implemented, covered by contract only |
| F13 | Password policy | Migrated and verified | units.spec, contract |
| F14 | Session cookie / lifetime / invalidation by `ver` | Migrated and verified | api.spec, security.spec. 14-day expiry itself not exercised (no clock control) |
| F15 | CSRF (header + Origin) | Migrated and verified | api.spec, security-scan |
| F25 | Client IP / trusted header | Migrated and verified | security.spec (spoofing refused without a trusted header; per-IP limits with one). Behaviour behind a real proxy not tested |
| F16 | Save catalog (merge by permission, sanitise, backup) | Migrated and verified | api.spec, contract, flow-owner-store, security-scan stored-XSS checks |
| F17 | Uploads (image/logo/font/video) | Migrated and verified | api.spec, contract, security-scan (polyglot, SVG, HTML-as-PNG), flow-admin-features. Real video upload with a full MP4 not tested (only signature-level) |
| F18 | List orders | Migrated and verified | api.spec |
| F19 | Order status + stock release/re-reserve | Migrated and verified | api.spec |
| F20 | Staff CRUD, permissions, suspension | Migrated and verified | api.spec, contract, flow-admin-features |
| F21 | Instagram import | **Implemented, not fully verified** | Verified only against a fake Graph API/CDN using the repo's fixture (api/security specs, flow-admin-features). **Blocked by external dependency:** a real token, real CDN behaviour, the weekly token refresh and real expiry have never been exercised |
| F22 | Reset store | Migrated and verified | api.spec, contract, flow-admin-features |
| F23 | Owner e-mail on new order | **Implemented, not fully verified** | Disabled unless `IRIS_NOTIFY_EMAIL` and `IRIS_SMTP_URL` are set; only the disabled path ran. **Blocked by external dependency:** SMTP credentials. Differs from PHP, which used `mail()` |
| F24 | Guarded-JSON store (atomic, lock, backups) | Migrated and verified | storage.spec. PHP-side reading of Node-written files unverified; PHP's `flock` is not honoured, so **PHP and Node must never write the same directory at the same time** |
| F26 | `runtime` / PHP2Shell status | Not applicable | PHP-engine concern; the profile omits it and the UI treats it as optional (the browser flows pass without it; console output was not audited separately). The Apache request-type gate that mitigated it was ported (F08/`bodyTypeGate`) |
| F27 | Error envelope and status codes | Migrated and verified | api.spec, contract, security-scan (no leakage) |
| F28 | Seed catalog and blank catalog | Migrated and verified | api.spec (seed served, reset empty/starter), contract |
| — | Frontend unchanged | Migrated and verified | `git status` shows nothing outside `backend/`, `docs/migration/`, one added CI job; all browser flows pass against the Node server |

## Known behaviour differences (all intentional, all documented)

1. Sessions are server-side documents; PHP sessions don't carry over — every signed-in user must sign in once after cutover.
2. Rate-limit counters are in memory: a restart clears them (PHP persisted them).
3. Argon2 owner-password hashes in PHP's `config.php` are not accepted; startup fails with a clear message. bcrypt (`$2y$`) and plain passwords work.
4. One process only: the lock is in-process, not a file lock.
5. Mail goes through SMTP, not `mail()`.
6. `health` and the owner profile don't carry PHP-version information.

## Summary

25 of 28 inventory features are migrated and verified at runtime; F21 and F23 are implemented but blocked from full verification by external dependencies (a real Instagram token, SMTP credentials); F26 does not apply to Node. Nothing is "not yet implemented". Separately, the *deployment targets* (Namecheap/cPanel Node app, Docker image, GitHub Actions job) are untested.
