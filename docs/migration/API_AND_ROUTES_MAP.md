# API and routes map

All JSON routes are `/api/index.php?r=<route>` in PHP. The NestJS server accepts that exact form (compat rewrite) **and** the clean form `/api/<route>`.
Envelope: success `{ok:true,…}`; failure `{ok:false,error:"<Arabic message>"}` with the HTTP status shown.
"CSRF" = requires header `X-Requested-With: iris` (+ Origin host match); applies to every route except public GETs.

| Method + route (`?r=`) | Auth | Body limit | Rate limit | PHP handler | NestJS controller.method |
|---|---|---|---|---|---|
| `GET health` | public | – | – | `route_health` | `HealthController.health` |
| `GET catalog` | public | – | – | `route_catalog_get` | `CatalogController.get` |
| `POST catalog/save` | any of products/categories/settings `edit` | 4 MiB | – | `route_catalog_save` | `CatalogController.save` |
| `POST upload?kind=image\|logo\|font\|video` | per kind (see below) | multipart, 40 MiB cap | – | `route_upload` | `UploadsController.upload` |
| `POST auth/login` | public (CSRF) | 64 KiB | 8 /15 min per IP, 20 /15 min per account | `route_login` | `AuthController.login` |
| `POST auth/logout` | public (CSRF) | – | – | `route_logout` | `AuthController.logout` |
| `GET auth/me` | public (returns `admin:null` when anonymous) | – | – | `route_me` | `AuthController.me` |
| `POST auth/password` | signed in | 4 MiB | – | `route_password` | `AuthController.changePassword` |
| `POST orders` | public (CSRF) | 64 KiB | 12 /h per IP | `route_order_create` | `OrdersController.create` |
| `GET orders` | `orders:view` | – | – | `route_orders_list` | `OrdersController.list` |
| `POST orders/status` | `orders:edit` | 4 MiB | – | `route_order_status` | `OrdersController.setStatus` |
| `POST orders/track` | public (CSRF) | 64 KiB | 40 /10 min per IP, 20 /h per phone | `route_order_track` | `OrdersController.track` |
| `GET users` | owner | – | – | `route_users_list` | `UsersController.list` |
| `POST users/save` | owner | 4 MiB | – | `route_users_save` | `UsersController.save` |
| `POST users/delete` | owner | 4 MiB | – | `route_users_delete` | `UsersController.remove` |
| `GET instagram/status` | `products:edit` | – | – | `route_instagram_status` | `InstagramController.status` |
| `POST instagram/connect` | owner | 4 MiB | – | `route_instagram_connect` | `InstagramController.connect` |
| `POST instagram/disconnect` | owner | – | – | `route_instagram_disconnect` | `InstagramController.disconnect` |
| `GET instagram/media?after=` | `products:edit` | – | – | `route_instagram_media` | `InstagramController.media` |
| `POST instagram/fetch` | `products:edit` | 4 MiB | – | `route_instagram_fetch` | `InstagramController.fetchPost` |
| `POST system/reset` | owner | 4 MiB | 5 /15 min per IP | `route_system_reset` | `SystemController.reset` |
| `GET ?r=page` (via rewrite of `/`, `/products/:slug`, `/collections/:slug`, `/about`, `/faq`, `/contact`, `/policies/:x`) | public | – | – | `iris_seo_page` | `SeoController.page` |
| `GET /sitemap.xml` | public | – | – | `iris_seo_sitemap` | `SeoController.sitemap` |
| `GET /robots.txt` | public | – | – | `iris_seo_robots` | `SeoController.robots` |
| `GET /uploads/<path>` | public | – | – | Apache static + `uploads/.htaccess` | `UploadsController.serve` |
| `GET /*` | public | – | – | `.htaccess` SPA fallback | static + SPA fallback |

Unknown route/method → `404 {"ok":false,"error":"المسار غير موجود."}` (PHP did not distinguish 405).

## Permission matrix

`orders`, `products`, `categories`, `settings` ∈ `none | view | edit` (`edit` ⊃ `view`). Owner has all `edit`.

* Catalog save: allowed if **any** of products/categories/settings is `edit`; each *section* the user cannot edit is taken from the stored catalog (not from the request).
* Upload: `logo`/`font` need `settings:edit`; `image`/`video` need `products:edit`; `image` also allowed with `categories:edit`.
* Owner-only: users, instagram connect/disconnect, system reset.

## Status codes used

400 validation · 401 bad credentials / expired session · 403 forbidden / CSRF / suspended / wrong reset password · 404 unknown route/order/staff · 409 stale cart, Instagram link expired · 413 body too large · 429 rate limit / open-order cap · 500 server · 502/503 upstream or missing owner password.

## Frontend compatibility notes

* `src/lib/api.ts` builds `${BASE}/index.php?r=…`; response must have `Content-Type: application/json` (otherwise the client reports "server unavailable").
* `health.demoLogin` is read by the login page; the PHP server never sets it (owner password is mandatory), and neither does the NestJS server.
* `auth.admin.runtime` (PHP engine warning) is optional in the UI; the NestJS server omits it.
