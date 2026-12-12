# Database schema

PostgreSQL 18, managed by Prisma. The source of truth is [prisma/schema.prisma](../prisma/schema.prisma); changes are made only through migrations (`pnpm db:migrate:dev`), applied in production by `prisma migrate deploy`.

Money is stored as whole Iraqi dinars (`Int`). Times are `timestamptz`; report day boundaries use `STORE_TIMEZONE`.

## Relations

```
categories 1──* products 1──* product_media
customers  1──* orders   1──* order_items *──0..1 products
users      1──* sessions
store_settings, coupons, instagram_connection, owner_setup_code   (single-store configuration)
rate_limit_hits, catalog_snapshots, import_runs                   (operational)
```

## Tables

| Table | Key | Contents and rules |
| --- | --- | --- |
| `users` | `id`; unique `username` | Owner and staff: name, title, role, four access levels, Argon2id hash, `session_version`, `active`. A partial unique index allows **one owner** |
| `sessions` | `token_hash` | SHA-256 of the cookie token, user, user version, expiry. Deleted with the user |
| `owner_setup_code` | single row | Hash of the one-time first-run code |
| `categories` | `id`; unique `slug` | Name, title, description, image, unit, `hidden`, `position` |
| `products` | `id` (text); unique `slug` | Category (delete restricted: products are moved first), SKU, names, summary, metal, price, old price, badge, stock, main image, swatches, tags, custom colours and sizes (JSON), page content (JSON), `source`/`source_url` for Instagram imports, `hidden`, `position` |
| `product_media` | unique (product, kind, position) | Gallery images and videos; deleted with the product |
| `customers` | unique `phone` | Latest name and e-mail for a normalised `07XXXXXXXXX` number |
| `orders` | `id` (starts at 1055) | Customer and delivery snapshot, payment, status, subtotal, discount, shipping, total, coupon, unique `idempotency_key` |
| `order_items` | unique (order, position) | Name, SKU, image, price and options **as sold**; `product_id` becomes null if the product is later deleted, `product_ref` keeps the original id |
| `coupons` | `code` | Percent (1–90), label, position |
| `store_settings` | single row | Delivery fee, free-delivery threshold, WhatsApp, Instagram, hero image, branding (JSON) |
| `instagram_connection` | single row | Encrypted long-lived token, account, expiry |
| `rate_limit_hits` | (bucket, key, time) index | Counted attempts for limits |
| `catalog_snapshots` | | Previous catalog before edits, resets and imports (last 30 per reason) |
| `import_runs` | unique `digest` | One row per legacy import, with its report |

## Enums

`UserRole` (owner, staff) · `AccessLevel` (none, view, edit) · `ProductBadge` (new, sale, exclusive, bestseller, limited, soldout) · `MediaKind` (image, video) · `OrderStatus` (pending, confirmed, preparing, shipped, delivered, cancelled, returned) · `PaymentMethod` (cod, zaincash, card — the storefront offers only `cod`).

## Seeding

`pnpm db:seed` (and `node apps/api/dist/cli/seed.js` in production) writes the starter catalog — 11 categories and 17 products (3 and 2 of them hidden) and delivery settings — **only** when there are no settings and no categories. It never changes a store that has data.
