# Decision log

Format: context → decision → consequence. Newest decisions last. Dates are 2026-12-09 unless stated.

## ADR-001 — Keep PHP as the reference; build the Node backend in a separate directory

*Context.* The brief forbids deleting or overwriting PHP and prefers a separate directory/branch. *Decision.* New code lives in `backend/` (branch `claude/php-nodejs-nestjs-migration-477264`); documentation in `docs/migration/`. The only edits outside them are an added CI job and one pointer row in the root `README.md`. *Consequence.* PHP deployments are untouched and remain the rollback.

## ADR-002 — No SQL database: a document-store port over the existing guarded-JSON files

*Context.* The brief assumes a relational schema; the PHP app has none (flat files, `DATABASE_ANALYSIS.md`). *Alternatives.* (a) PostgreSQL/Prisma + data migration; (b) SQLite; (c) keep the file format behind a repository interface. *Decision.* (c). *Why.* Zero-conversion cutover and rollback, no change to business rules, no risk to live data, identical backups/ops. *Consequence.* Single-process constraint (in-process mutex); a SQL implementation can replace `FileDocumentStore` later without touching services.

## ADR-003 — Same HTTP contract, including `/api/index.php?r=<route>`

*Context.* The frontend must not change. *Decision.* A tiny middleware rewrites the legacy URL to `/api/<route>`; both forms work. *Consequence.* Frontend byte-identical; clean URLs available for new clients.

## ADR-004 — NestJS 12 on Express 5, ESM, TypeScript 5.9, `node --test`

*Context.* Requested stack is NestJS. TypeScript 7 is not accepted by Nest's tooling and ts-jest didn't work with it. *Decision.* TS 5.9.3 (NodeNext), Nest 12.6.3 with the Express adapter, Node ≥ 22, Node's built-in test runner with supertest and `@nestjs/testing`. *Consequence.* No Jest dependency tree; tests compile with the app.

## ADR-005 — Declarative access control

*Decision.* A global `AccessGuard` driven by an `@Access(...)` decorator (`public | user | owner | catalogEdit | {section, level}`), a global exception filter producing the PHP error envelope, and a `Fail` exception carrying the HTTP status. *Consequence.* Authorisation is visible next to each route and a test asserts every API handler is decorated. Undecorated handlers are public by design (SEO pages), so the test is what protects against omissions.

## ADR-006 — PHP-faithful validation helpers instead of generic DTO libraries

*Context.* Messages, limits, trimming, `empty()` semantics, rounding and ASCII-only case folding are part of observable behaviour. *Decision.* Port the PHP helpers literally (`common/validators.ts`, `catalog-sanitizer.ts`) rather than class-validator DTOs. *Consequence.* Behavioural parity at the cost of fewer declarative DTOs; request bodies are parsed per route with the PHP size limits (Nest's body parser is disabled).

## ADR-007 — Sessions as server-side documents; PHP sessions are not migrated

*Decision.* Random 192-bit token, SHA-256 stored in a `sessions` document, 14-day absolute life, `ver` invalidation. *Consequence.* Everyone signs in once after cutover; a leaked data file does not reveal usable tokens.

## ADR-008 — Argon2 not supported

*Decision.* Refuse an argon2 `IRIS_ADMIN_PASSWORD` at startup with an explanatory message instead of adding a native dependency. *Consequence.* Owners who used an argon2 hash in PHP's config must supply a plain password or a bcrypt hash.

## ADR-009 — In-memory rate limiting

*Decision.* Same windows and limits as PHP, held in memory. *Consequence.* Cleared on restart; single process.

## ADR-010 — Apache duties moved into the app

*Decision.* Reimplement `.htaccess` behaviour in Node (headers/CSP with the inline-script hash, noindex paths, dotfile blocking, upload sandbox, cache policy, SPA fallback, request-type gate, gzip); SEO routes win over same-named static files. *Evidence for each in `TEST_RESULTS.md`; three gaps were found by the repository's own scripts and fixed.*

## ADR-011 — SMTP for order e-mail

*Decision.* nodemailer through `IRIS_SMTP_URL`, enabled only with `IRIS_NOTIFY_EMAIL` as well. *Consequence.* Not verifiable without credentials; documented as such.

## ADR-012 — Verification by the repository's existing PHP-era suites plus new tests

*Decision.* Use the unchanged `scripts/qa/*` scripts as the parity oracle (they encode PHP behaviour), and add `backend/test/*` for what they don't reach. *Consequence.* Strong evidence for the HTTP contract; no direct PHP-vs-Node differential run.

## ADR-013 — No Docker/AWS or cPanel claims without a run

*Decision.* Dockerfile, compose and Passenger notes are provided, labelled untested in `backend/README.md`, `MIGRATION_REPORT.md` and the parity report.
