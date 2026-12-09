# API documentation (NestJS backend)

The contract is the PHP one, unchanged. Every route is reachable at two equivalent URLs:

* the legacy form the frontend uses: `/api/index.php?r=<route>[&extra=…]`
* the clean form: `/api/<route>`

Responses are JSON. Success: `{ "ok": true, …payload }`. Failure: `{ "ok": false, "error": "<Arabic message>" }` with the HTTP status below.
Unknown API routes → 404 in the same envelope; unexpected errors → 500 with a generic message (details only in the server log).

## Conventions

* **CSRF**: every state-changing request must carry `X-Requested-With: iris`, and if an `Origin` header is present its host must match the request host. Otherwise 403.
* **Session**: cookie `IRISADMIN` (random 192-bit token, `HttpOnly; SameSite=Strict; Path=/`, `Secure` over HTTPS, 14 days). Only a hash of the token is stored server-side.
* **Body types**: `application/x-www-form-urlencoded` POSTs are refused (403); `multipart/*` only on `upload` and only when an `IRISADMIN` cookie is present (403 otherwise).
* **Body limits**: 64 KiB on public routes (login, order, track), 4 MiB on panel routes → 413.
* **Access levels**: `public`; `user` (any signed-in account); `owner`; `catalogEdit` (edit on products, categories or settings); or a section + level (`orders:view`, `orders:edit`, `products:edit`). Not signed in → 401; signed in without permission → 403.
* **Rate limits** (sliding window, in memory): see each route.

## Routes

| Route | Method | Access | Request | Success payload | Errors / limits |
|---|---|---|---|---|---|
| `health` | GET | public | – | `server:"nestjs"`, `writable`, `uploads`, `catalog:"owner"\|"seed"`, `passwordSet`, `instagram`, `limits{image,font,video}`, `siteUrl`, `clientIp` | – |
| `catalog` | GET | public | – | `catalog{categories[],products[],settings,updatedAt?}` | – |
| `catalog/save` | POST | catalogEdit | `{catalog}` | `catalog` (as stored) | 400 validation; sections the account may not edit are kept from the stored catalog (merge), not rejected |
| `auth/login` | POST | public | `{username,password}` | `admin{…}` + cookie | 401 wrong credentials (same message for unknown user); 403 suspended account; 429 after 8 attempts/IP or 20/account per 15 min |
| `auth/logout` | POST | public | – | `ok` | – |
| `auth/me` | GET | public | – | `admin{…}` or `admin:null` | – |
| `auth/password` | POST | user | `{current,next}` | `ok` | 400 policy / unchanged / wrong current; other sessions of the account are ended, this one stays |
| `orders` | POST | public | `{customer{name,phone,email?},delivery{governorate,district,neighborhood?,landmark,details?,notes?},lines[{productId,qty,options?}],couponCode?,payment?}` | `order{…}` | 400 validation (cart 1–30 lines, qty 1–10, ≤ 50 pieces); 409 product gone/hidden/insufficient stock/coupon gone; 429 more than 12 orders/h per IP, or 3 open orders for the phone within 24 h |
| `orders` | GET | orders:view | – | `orders[]` (newest first) | – |
| `orders/status` | POST | orders:edit | `{id,status}` status ∈ pending, confirmed, preparing, shipped, delivered, cancelled, returned | `order` | 400 unknown status; 404 unknown order. Moving into cancelled/returned gives the stock back; moving out takes it again |
| `orders/track` | POST | public | `{id,phone}` | `order` (public fields only: no customer/delivery details) | 404 no match; 429 over 40/10 min per IP or 20/h per phone |
| `users` | GET | owner | – | `users[]`, `owner{username}` | – |
| `users/save` | POST | owner | `{user:{id?,username,name,title?,password?,active?,permissions{orders,products,categories,settings: none\|view\|edit}}}` | `users[]` | 400 username/password rules, reserved owner name, duplicate; max 50 staff |
| `users/delete` | POST | owner | `{id}` | `users[]` | 404 unknown |
| `upload` | POST | catalogEdit | multipart field `file`, query `kind=image\|logo\|font\|video` | `url` (`/uploads/YYYY/MM/<random>.<ext>`) | 400 content not matching the kind or undecodable image; 413/400 over 8 MiB image / 5 MiB font / 40 MiB video. Content is sniffed by magic bytes; the extension and MIME type sent by the client are ignored |
| `instagram/status` | GET | products:edit | – | `connected`, `username?`, `accountType?`, `connectedAt?`, `expiresAt?` | – |
| `instagram/connect` | POST | owner | `{token}` | `connected:true`, account info (never the token) | 400 malformed token; 409 expired token; 502 Instagram error |
| `instagram/disconnect` | POST | owner | – | `connected:false` | – |
| `instagram/media` | GET | products:edit | query `after?` | `posts[]`, `next?`, `username` | 409 not connected / token expired |
| `instagram/fetch` | POST | products:edit | `{id,childIds?[]}` (client sends ids only; URLs come from the Graph API) | `media[{url,…}]`, `permalink`, `caption` | 400 bad id; 502 host outside the Instagram CDN allow-list or too many redirects |
| `system/reset` | POST | owner | `{mode:"empty"\|"starter",confirm:"إعادة ضبط المتجر",password}` | `catalog`, `mode` | 400 wrong phrase; 403 wrong password; 429 after 5 attempts / 15 min. Writes `backups/reset-*.php` first |

## Non-API routes served by the same process

| Path | Behaviour |
|---|---|
| `/`, `/products/:slug`, `/collections/:slug`, `/about`, `/faq`, `/contact`, `/policies/:name` | The built `index.html` with server-written title, description, Open Graph/Twitter tags, canonical, JSON-LD and `<noscript>` summary. Unknown/hidden slug → 404. When `IRIS_SITE_URL` is set, other hosts get a 301 to the canonical host; when not set, every page is `noindex` |
| `/sitemap.xml`, `/robots.txt` | Generated from the live catalog (take precedence over files of the same name in the web root) |
| `/uploads/**` | Served inert: `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, no script execution |
| other GET paths | Static storefront files, else the SPA `index.html` (not for `/api`, `/uploads`, `/assets`, `/brand`, `/images`: 404) |
| dotfiles, `*.bak *.log *.sql *.sh *.md *.tmp` | 404 |

Security headers (CSP with the SHA-256 of the inline boot script, `X-Frame-Options`, `Referrer-Policy`, etc.) are identical to `scripts/deploy/csp.mjs` — asserted by a test.

## Differences from the PHP API

None in routes, payloads or status codes that the repository's contract suite, security scan, SEO check and browser flows could detect (see `TEST_RESULTS.md`). Intentional/necessary differences:

1. `health` reports `server:"nestjs"` and omits PHP-engine fields (`php`, `version`, `phpFix`, `runtime`); the owner profile has no `runtime` block.
2. Session tokens are stored hashed in a `sessions` document instead of PHP's native session files (14-day absolute lifetime).
3. Rate-limit counters are in memory (reset on restart) instead of the `ratelimit` document.
4. Order e-mail uses SMTP (`IRIS_SMTP_URL`) instead of PHP `mail()`.
