# Database migration report

## Outcome

**There is no database to migrate.** The PHP application stores everything in guarded JSON documents (`DATABASE_ANALYSIS.md`). The brief's "preserve the schema / use an ORM / write migrations" therefore had nothing literal to apply, and introducing PostgreSQL/MySQL/Prisma would have been a redesign plus a data migration of a live store — explicitly against "do not change business rules" and "never modify production-like data without a verified backup". The decision is recorded as ADR-002 in `DECISIONS.md`.

What was done instead:

| Item | Result |
|---|---|
| On-disk format | Same files, same names (`<name>.php`), same guard line, same JSON shape (4-space indent, unescaped unicode and slashes), same atomic tmp+rename write |
| Repository layer | `DocumentStore` port with `FileDocumentStore`; services depend on the port, so a SQL implementation could be added later without touching business code |
| Concurrency | One in-process mutex around every read-modify-write (`transaction()`); 50 concurrent increments lose nothing (test) |
| Backups | Catalog backup before each save (30 kept); reset writes `backups/reset-*.php` first |
| Existing data | Used as-is: set `IRIS_DATA_DIR` to the PHP data directory. No transformation step exists |
| Passwords | `$2y$` hashes verify unchanged; new hashes are written as `$2y$` |

## Verified

* Reading a file formatted exactly as PHP writes it, writing the same format, tolerance of missing/corrupt/null documents, name sanitising, atomicity on failure, backup rotation (`backend/test/storage.spec.ts`).
* All business flows (orders, stock, staff, reset…) through the repository against a fresh data directory (api/security specs and the repo's contract suite and browser flows).

## Not verified

* **A real production data directory was never opened by this code**; no copy of live data was available. Fixtures were built from the PHP source's writer.
* **PHP reading Node-written files** (needed for rollback). PHP was not available. Risk is low because the writer reproduces the PHP format, but verify on a *copy*: write an order through Node, then start PHP on the copy and list orders.
* **Concurrent PHP + Node access** is unsupported (different locks).

## Cutover procedure and rollback

See `backend/README.md` ("Cutting over from the PHP site"). Before step 2, make a verified backup (copy the data and uploads directories and open one file from the copy). Rollback = stop Node, start PHP on the unmodified original directory (or on the copy Node used, after the check above).

## Differences in stored data after cutover

| Document | Change |
|---|---|
| `sessions` | New document written by Node (hashed tokens). PHP ignores it |
| `ratelimit` | No longer written (in-memory) |
| `catalog`, `orders`, `users`, `auth`, `instagram` | Same shape; Node preserves unknown fields it round-trips only where the PHP sanitiser also preserved them (the catalog is re-sanitised on every save, as in PHP) |
