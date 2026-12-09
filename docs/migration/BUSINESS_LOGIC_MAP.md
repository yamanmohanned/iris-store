# Business logic map

Each rule: where it lives in PHP → where it lives in NestJS. Rules were ported function-by-function; any deliberate difference is listed in `MIGRATION_RISK_REGISTER.md`.

## Orders (`index.php route_order_create`, runs entirely under the global lock)

1. CSRF check; rate limit `order` 12/h per IP (counted even when later validation fails).
2. Body ≤ 64 KiB. Customer name: required, 2–80 chars. Phone: normalised Iraqi mobile `07XXXXXXXXX` (strips non-digits, `00964`/`964` prefix, adds leading 0 to 10-digit `7…`), else 400. Email optional, ≤120, must be a valid address.
3. Delivery: governorate (≤40, req), district (≤80, req), neighborhood (≤120), landmark (≤200, req), details (≤300), notes (≤500).
4. Payment must be `cod` (default `cod`); anything else → 400 "unsupported".
5. Lines: 1–30 lines; each `productId` must exist (else 409 "refresh cart"), product not `hidden` and its category not hidden (409), `qty` integer 1..10, total pieces ≤ 50, **cumulative qty per product ≤ stock** (409 with remaining stock), options `metal`/`size` ≤ 80 chars.
6. Abuse cap: ≥3 `pending` orders from the same phone in the last 24 h → 429.
7. Prices are **never** taken from the client: line price = current product price; name/sku/image snapshotted.
8. Coupon (optional, upper-cased ≤24): must exist in `settings.coupons`, else 409; `discount = round(subtotal × percent / 100)`.
9. Shipping: free when `freeShippingThreshold > 0` and `(subtotal − discount) ≥ threshold`, else `shippingFee` (settings values, falling back to config defaults 5000 / 50000).
10. Order id = `orders.next` (initial 1055), prepended to the list, `next++`; stock reserved (`max(0, stock − qty)`) and catalog saved. Owner e-mail sent after the lock is released (failures are swallowed).

## Order status (`route_order_status`)

Statuses: pending, confirmed, preparing, shipped, delivered, cancelled, returned. Moving into `cancelled`/`returned` from a non-released state returns each line's qty to stock; moving out of those states re-reserves it (never below 0). `updatedAt` set. 404 if the id is unknown.

## Order tracking (`route_order_track`)

Id digits-only (≤12), phone normalised; both must match one order or 404 (generic message). Limits per IP and per phone. Response keeps only `id, createdAt, updatedAt, status, payment, lines, subtotal, discount, shipping, total, couponCode` (no name/address/notes).

## Catalog (`iris_clean_catalog`, `iris_merge_for_permissions`)

See `DATABASE_ANALYSIS.md` for every field limit. Behaviours worth stating:
* Validation errors abort the whole save with 400 and an Arabic message naming the offending item.
* `iris_image` accepts only a site-relative path (`/…`, not `//`, no `\`, no `..`, no whitespace/quotes/angle brackets) or an `https://` URL without those characters.
* `gallery` falls back to `[image]`; `oldPrice` only stored when > 0; custom colour names de-duplicated by name (last wins) and must have `#rrggbb`.
* Staff save sends the whole catalog; sections they cannot edit are replaced by the stored ones **before** validation; without `products:edit` the save fails (403) if it would leave a product in a deleted category.
* Save order: merge → clean → backup (keeps 30) → `updatedAt = now` → atomic write.

## Auth (`route_login`, `route_password`, `users.php`)

* Owner credentials come from config (username, password plain or bcrypt hash) until the owner changes it in the panel (`auth` doc with bcrypt + `ver`). A config password that is `CHANGE-ME`, weak, or contains the username counts as **not configured** → login returns 503 with setup instructions.
* Login counts the attempt first (IP 8/15 min, account 20/15 min), verifies, sleeps 400 ms on failure, returns the same 401 message for unknown/incorrect, a distinct 403 for a suspended staff account, resets counters on success, rotates the session id.
* Password policy: 8–128 chars (code points), not in a 60-entry common list, not one repeated char, not an ascending/descending run of `[a-z0-9]`, must not contain the username (when ≥ 3 chars).
* Changing own password requires the current one, must differ, bumps `ver` and keeps only the current session valid.
* Staff: unique lowercase username ≠ owner's, name 2–60, title ≤ 40, password required on create (and on edit only when provided), `active=false` or password change bumps `ver` (kills sessions), max 50, delete returns the remaining list.

## Uploads (`media.php`)

Type is decided from the first bytes (JPEG, PNG, GIF, WebP, WOFF2/WOFF/OTF/TTF, MP4 `ftyp`, WebM EBML), never from name or MIME. `kind` must match the file family; images must also decode (`getimagesize`). Limits image 8 MiB, font 5 MiB, video 40 MiB. Name `bin2hex(10 random bytes).ext` under `uploads/YYYY/MM` (fonts under `uploads/fonts`). SVG/HTML/script uploads are impossible by construction.

## Instagram (`instagram.php`, `media.php`)

Graph `https://graph.instagram.com/v25.0`. Token pattern `[A-Za-z0-9_\-.|]{40,600}`, verified by calling `/me`; stored only server-side. Media list pages of 24 with opaque cursor. Fetch takes a numeric post id, re-reads the post from Graph (the client never supplies media URLs), downloads only from `*.cdninstagram.com` / `*.fbcdn.net` over HTTPS, re-validating every redirect (≤ 4 hops), ≤12 items, per-file size caps (image 15 MiB, video 40 MiB), blocked videos fall back to their poster. Token older than 7 days is refreshed lazily. Graph error 190 → 409 "reconnect".

## Reset (`reset.php`)

Owner only; counts the attempt (5/15 min) before verifying; requires the literal phrase `إعادة ضبط المتجر` and the owner's password (403 if wrong); writes a `backups/reset-*` snapshot of catalog/orders/users; deletes orders, users, instagram docs and all uploads; mode `empty` writes a blank catalog (config shipping defaults), `starter` removes the catalog so the seed shows again.

## SEO (`seo.php`)

* Canonical origin = configured `site_url` (never the request `Host`). While unset: every page `noindex`, `robots.txt` disallows all, sitemap flagged noindex.
* With `site_url` set and a different `Host`, respond `301` to the canonical host + same path.
* Per path: home (Organization + WebSite JSON-LD, category list), static pages from `seoPages.json`, `/collections/:slug` (real category, or virtual `all`/`offers`; offers with no discounted items are `noindex`), `/products/:slug` (Product + BreadcrumbList JSON-LD, price in IQD, availability from stock), `noindexPrefixes` (cart, checkout, admin…), else `404` + `noindex`.
* Any failure returns the unmodified `index.html`.
* Descriptions are clipped on a word boundary at 200 chars with `…`; all catalog text is HTML-escaped; JSON-LD is encoded with `JSON_HEX_TAG|HEX_AMP`.

## Rate limiting (`iris_rate_limit`)

Sliding window per `bucket:sha256(subject)`; `max` hits within `window` seconds; hit counted when allowed; `reset` clears a subject. Subjects: client IP, `u:<username>`, `p:<phone>`. Client IP is `REMOTE_ADDR` unless one explicit trusted header is configured and contains a valid IP.
