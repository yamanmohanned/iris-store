# Feature inventory (PHP reference → NestJS target)

IDs are used by `FEATURE_PARITY_REPORT.md`. "PHP source" cites the reference implementation.

## Public (no login)

| ID | Feature | PHP source | Frontend consumer | NestJS module |
|---|---|---|---|---|
| F01 | Health/readiness (`GET health`): writable data dir, uploads dir, catalog source (`owner`/`seed`), `passwordSet`, outbound HTTP available, upload limits, `siteUrl`, `clientIp` | `index.php route_health` | `AdminLogin.tsx` (reads `demoLogin`), ops | `health` |
| F02 | Read catalog (categories, products, settings); owner catalog or bundled seed | `route_catalog_get`, `iris_catalog` | `state/catalog` | `catalog` |
| F03 | Place order: validation, server-side pricing from catalog, coupon, shipping rule, stock check + reservation, 3-pending-per-phone/day cap, 50-piece cap, IP rate limit 12/h, owner e-mail | `route_order_create`, `iris_notify_owner` | checkout | `orders`, `notifications` |
| F04 | Track order by id + phone (public subset only; 40/10 min per IP, 20/h per phone) | `route_order_track`, `iris_order_public` | track-order page | `orders` |
| F05 | Crawler-facing pages: title/description/OG/Twitter/canonical/JSON-LD/`noscript`, 404 status for unknown slugs, `noindex` rules, canonical-host 301 | `seo.php iris_seo_page/meta/render` | search engines, WhatsApp/FB previews | `seo` |
| F06 | `sitemap.xml` (home, static pages, categories, virtual collections, products + images) | `iris_seo_sitemap` | search engines | `seo` |
| F07 | `robots.txt` (blocks everything until `site_url` is set) | `iris_seo_robots` | search engines | `seo` |
| F08 | Static hosting: built SPA, SPA fallback, `/uploads` served inert, cache headers, `X-Robots-Tag` on private paths, security headers/CSP | `server/hosting/.htaccess`, `uploads/.htaccess`, `scripts/deploy/csp.mjs` | browser | `static` (in `main.ts`/`StaticModule`) |

## Authentication / sessions

| ID | Feature | PHP source | NestJS module |
|---|---|---|---|
| F09 | Login (owner from config + staff), per-IP (8/15 min) and per-account (20/15 min) limits counted *before* verification, 400 ms delay on failure, equal-time dummy hash for unknown staff, suspended-account message | `route_login` | `auth` |
| F10 | Logout (destroy session, expire cookie) | `route_logout` | `auth` |
| F11 | Current account (`auth/me` → `admin` or `null`) | `route_me`, `iris_current_user` | `auth` |
| F12 | Change own password (owner → `auth` doc; staff → users doc), bumps `ver` to end other sessions | `route_password` | `auth` |
| F13 | Password policy (8–128 chars, common list, repeated char, sequences, contains username) | `iris_password_problem` | `auth` (`password-policy`) |
| F14 | Session: cookie `IRISADMIN`, 14 d, HttpOnly, SameSite=Strict, Secure on HTTPS, absolute cap, `ver` match, staff re-read each request | `iris_session_start/current_user` | `auth` |
| F15 | CSRF defence: `X-Requested-With: iris` + Origin host match | `iris_require_same_origin` | `common/guards` |
| F25 | Client IP for limits (`REMOTE_ADDR`, or one configured trusted header) | `iris_client_ip` | `common` |

## Admin (session + permission)

| ID | Feature | Permission | PHP source | NestJS module |
|---|---|---|---|---|
| F16 | Save catalog: permission-aware merge, strict cleaning of categories/products/settings/branding/fonts, backup (keep 30), `updatedAt` | any catalog `edit` | `route_catalog_save`, `iris_clean_*` | `catalog` |
| F17 | Upload image/logo/font/video: magic-byte sniff, `getimagesize` check, per-type limits, random name under `uploads/YYYY/MM` (`fonts/`) | catalog edit + per-kind | `route_upload`, `iris_store_file` | `uploads` |
| F18 | List orders | `orders:view` | `route_orders_list` | `orders` |
| F19 | Change order status (7 statuses); cancel/return releases stock, undo re-reserves | `orders:edit` | `route_order_status` | `orders` |
| F20 | Staff list/save/delete, max 50, username rules, reserved owner name, kick on password change / deactivation | owner | `inc/users.php` | `users` |
| F21 | Instagram: status, connect (token), disconnect, media page (24, cursor), fetch one post (server-side download, ≤12 media, poster for videos), weekly token refresh, host allow-list, redirect re-validation | status/media/fetch: `products:edit`; connect/disconnect: owner | `inc/instagram.php`, `media.php` | `instagram` |
| F22 | Reset store (`empty`/`starter`), phrase + password + 5/15 min limit, backup file, purge uploads, wipe orders/users/instagram | owner | `inc/reset.php` | `system` |

## Cross-cutting

| ID | Feature | PHP source | NestJS |
|---|---|---|---|
| F23 | Owner e-mail on new order (UTF-8 subject, `no-reply@<site host>`) | `iris_notify_owner` | `notifications` (SMTP via env; **disabled when unset**) |
| F24 | Guarded-JSON store: atomic write, global lock, dated backups | `iris_read/write/locked/backup` | `storage` |
| F26 | Owner profile `runtime` {php version, PHP2Shell fix status} | `iris_php_fix_status` | **Not applicable** to Node (PHP engine CVE); see risk R-09 |
| F27 | JSON error envelope `{ok:false,error}` with Arabic messages and exact HTTP codes; 500 hides internals | `iris_fail`, exception handler | `common/filters` |
| F28 | Seed catalog fallback + `blank` catalog for reset | `iris_catalog`, `iris_blank_catalog` | `catalog` |

## Frontend (unchanged — preserved)

All 185 files in `src/` and 295 in `public/` are kept as-is. The single coupling is the URL shape `/api/index.php?r=<route>` and the JSON envelope; the NestJS server honours both.
