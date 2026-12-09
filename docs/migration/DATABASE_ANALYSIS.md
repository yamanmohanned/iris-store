# Database analysis

## Engine

**None.** The PHP application uses no database server and no embedded SQL engine. Persistence is a directory of JSON documents (`server/api/data/`, configurable by `IRIS_DATA_DIR` in the NestJS port). This was verified by reading every PHP file: storage is exclusively `iris_read` / `iris_write` in `lib.php`.

Therefore there are no tables, foreign keys, indexes, collations or SQL migrations to preserve. What is preserved instead is: **file names, JSON shapes, constraints enforced in code, and the on-disk format.**

## On-disk format

```
<IRIS_DATA_DIR>/<name>.php        guarded JSON document
   line 1 : <?php http_response_code(404); exit; ?>\n     (exact bytes; IRIS_GUARD)
   rest   : JSON (UTF-8, unescaped unicode/slashes, pretty-printed by PHP)
<IRIS_DATA_DIR>/.lock             global lock file (flock) — PHP only
<IRIS_DATA_DIR>/backups/          catalog-YYYYMMDD-HHMMSS-xxxx.php (keep 30), reset-*.php
<IRIS_DATA_DIR>/sessions/         PHP session files (only if system save path unwritable) — not portable
<IRIS_DATA_DIR>/dl-*.tmp          transient media downloads
<IRIS_DATA_DIR>/catalog.seed.json bundled starter catalog (plain JSON, read only)
```

Writes: JSON to a random `*.tmp`, `LOCK_EX`, then `rename` (atomic). The NestJS store writes the same bytes the same way, so the two servers can read each other's files (rollback to PHP stays possible).

## Documents ("collections")

| Document | Written by | Shape (authoritative: `index.php`, `users.php`) |
|---|---|---|
| `catalog` | catalog save, order create (stock), order status (stock), reset | `{categories: Category[], products: Product[], settings: Settings, updatedAt: ISO}` |
| `orders` | order create/status | `{next: int (starts 1055), orders: Order[] (newest first)}` |
| `users` | staff CRUD, login (`lastLoginAt`), password change | `{users: Staff[]}` |
| `auth` | owner password change | `{hash: "$2y$…", changedAt: ISO, ver: int}` |
| `instagram` | connect, token refresh | `{token, userId, username, accountType, connectedAt, refreshedAt, expiresAt}` — **secret**, never exposed |
| `ratelimit` | every limited route | `{ "<bucket>:<sha256(subject)>": [unix-timestamps…] }` |
| `backups/*` | catalog save, reset | copies / snapshots |

### Category
`slug` (unique, `^[\p{L}\p{N}][\p{L}\p{N}-]*$`, ≤120) · `name` (≤80, required) · `title` (≤120, defaults to name) · `description` (≤1500) · `image` (URL) · `unit?` (≤40) · `hidden?: true`. Max 200 categories.

### Product
`id` (unique, `^[A-Za-z0-9_-]+$`, ≤64) · `slug` (unique) · `sku` (≤40) · `name` (≤200) · `shortName` (≤120, defaults to name) · `category` (must reference an existing category slug — the only foreign key in the system, enforced at save time) · `summary` (≤500) · `metal` (≤120) · `price` int 0..1e9 · `stock` int 0..1e6 · `image` · `gallery[≤12]` (defaults to `[image]`) · optional: `oldPrice`, `badge ∈ {new,sale,exclusive,bestseller,limited,soldout}`, `swatches ⊂ {gold,white,rose,silver,black}`, `customColors[≤12]{name≤30,hex #rrggbb}`, `sizes[≤30]{label≤40,note≤80,soldOut}`, `tags[≤20]`, `videos[≤3]`, `source ^ig:[A-Za-z0-9_]+$` + `sourceUrl`, `hidden`, `content{description[≤10 ×3000], specs[≤40]{label≤120,value≤300}, story{eyebrow,title,body,hallmarkTitle,hallmarkNumber}, certificate{title,note,badge}}`. Max 3000 products.

### Settings
`shippingFee` (0..1e7) · `freeShippingThreshold` (0..1e9) · `coupons` map `CODE → {percent 1..90, label≤80}` (code `^[A-Z0-9_-]{2,24}$`, ≤100) · `whatsapp` (digits, ≤15) · `instagram` (handle, `^[A-Za-z0-9._]{1,30}$`) · `heroImage` · optional `branding{logo, logoDark, logoTint, showWordmark:false, bodyFont, headingFont}` (font = `{preset ∈ plex|messiri|cairo|tajawal|almarai}` or `{name≤60, regular, bold?}` with `/uploads/fonts/<20 hex>.<woff2|woff|ttf|otf>`).

### Order
`id` int (sequence from `orders.next`) · `createdAt`, `updatedAt?` ISO · `status ∈ {pending,confirmed,preparing,shipped,delivered,cancelled,returned}` · `customer{name,phone(07XXXXXXXXX),email?}` · `delivery{governorate,district,neighborhood,landmark,details?,notes?}` · `payment: "cod"` · `lines[{productId,name,sku,image,qty,price,options?{metal,size}}]` · `subtotal, discount, shipping, total` · `couponCode?`.

### Staff
`id` (`u-<12 hex>`) · `username` (`^[a-z0-9._-]{3,32}$`, unique, ≠ owner) · `name` (2..60) · `title` (≤40) · `permissions{orders,products,categories,settings ∈ none|view|edit}` · `active` · `createdAt`, `updatedAt?`, `lastLoginAt?` · `ver` int · `hash` (bcrypt `$2y$`). Max 50.

## Integrity rules enforced in code (the "constraints")

* Unique category slug, product id, product slug (case-sensitive).
* `product.category` ∈ category slugs; staff without `products:edit` cannot save a catalog that orphans products.
* Order lines reference products by `id`; lines snapshot name/sku/image/price, so later catalog edits never change past orders.
* Stock never goes negative (`max(0, …)`); reserve on order, release on cancel/return, re-reserve on un-cancel.
* One global lock serialises all read-modify-write sequences (PHP `iris_locked`; NestJS in-process async mutex — the NestJS app must run as a **single process**, documented).

## Migration plan for data

1. Stop the PHP site (or put it in maintenance).
2. **Back up** `api/data/` (the docs' `backup.sh`/zip; the reset route also writes `backups/`).
3. Point `IRIS_DATA_DIR` at that directory (or copy it). No conversion is required: `catalog`, `orders`, `users`, `auth`, `instagram` are read as-is; bcrypt hashes verify unchanged.
4. Not carried over: PHP session files (admins sign in again) and the `ratelimit` document (counters start empty).
5. Rollback: stop Node, start PHP on the same directory — NestJS keeps the PHP format; the only extra files it adds are its own `sessions/` documents, which PHP ignores.

`backend/test/storage.spec.ts` covers read/write of the PHP format (fixture-based) and `backend/test/units.spec.ts` the bcrypt `$2y$` vector (see `TEST_RESULTS.md`). Writing a file with Node and reading it with PHP has **not** been exercised (no PHP runtime available).
