# API documentation

Base path `/api/v1`, JSON. The machine-readable description is [openapi.json](openapi.json) and the endpoint list is [api-endpoints.generated.md](api-endpoints.generated.md); both are produced from the running code by `pnpm docs:api`. Swagger UI is at `/api/v1/docs` (always on in development; in production only with `ENABLE_API_DOCS=true`).

## Conventions

- Success: `{ "ok": true, ... }`. Failure: `{ "ok": false, "error": "<message in Arabic>" }` with the HTTP status.
- Every `POST`, `PUT`, `PATCH` and `DELETE` must send `X-Requested-With: iris`; browsers must come from the store's own origin (or one listed in `ALLOWED_ORIGINS`).
- Sign-in sets the `iris_session` cookie (`HttpOnly`, `SameSite=Strict`, 14 days). There are no API keys or bearer tokens.
- Statuses: `400` invalid input, `401` not signed in, `403` not allowed or CSRF, `404` not found, `409` conflict, `413` too large, `429` rate limited (with `Retry-After`, seconds).

## Who may call what

| Area | Access |
| --- | --- |
| `health/*`, `catalog`, `coupons/check`, `orders` (create), `orders/track`, `setup`, `auth/login`, `auth/logout`, `auth/me` | public |
| `auth/password` | any signed-in account |
| `admin/orders` | `orders` view (read) / edit (status) |
| `GET admin/catalog` | any signed-in account |
| `admin/catalog/import`, `admin/products` | `products` edit |
| `admin/categories` | `categories` edit |
| `admin/uploads` | by file kind: logos and fonts need `settings`, pictures and video `products` (pictures also `categories`) |
| `admin/settings` | `settings` edit |
| `admin/staff`, `admin/analytics`, `admin/customers`, `admin/inventory`, `admin/system/reset`, `admin/instagram/connection` | owner |
| `GET admin/instagram`, `admin/instagram/media`, `admin/instagram/fetch` | `products` edit |

The authorization matrix in `apps/api/test/auth-staff.test.ts` checks each role against these rules.

## Examples

Create an order (prices come from the database, whatever the client sends):

```http
POST /api/v1/orders
X-Requested-With: iris
Idempotency-Key: 6f1c0e2a-0d3e-4f57-9a57-1d9a2b0f6a11

{
  "customer": { "name": "<name>", "phone": "07XXXXXXXXX" },
  "delivery": { "governorate": "بغداد", "district": "<district>", "landmark": "<landmark>" },
  "payment":  "cod",
  "lines":    [{ "productId": "<id>", "qty": 1 }]
}
```

Track it (returns status, items and amounts, never name or address):

```http
POST /api/v1/orders/track
X-Requested-With: iris

{ "id": "1055", "phone": "07XXXXXXXXX" }
```

The exact field lists are in `openapi.json` (request schemas are generated from the same Zod schemas that validate the requests).

## Limits

| What | Limit |
| --- | --- |
| Global | `THROTTLE_LIMIT` requests per minute per client (600) |
| Sign-in | 8 per address and 20 per account per 15 minutes |
| Orders | 12 per hour per address; 3 unconfirmed orders per phone per 24 hours; 10 per line, 50 pieces, 30 lines |
| Uploads | images 8 MB (JPEG, PNG, WebP, GIF), fonts 5 MB (WOFF2, WOFF, TTF, OTF), video 40 MB (MP4, WebM) |
