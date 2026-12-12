# Architecture

```
Browser ──HTTPS──► Caddy ──/api/*, /uploads/*──► NestJS API ──► PostgreSQL
                     │                               │
                     └──everything else──► Next.js ──┘ (server rendering calls the API inside the network)
                                                     └──► uploads volume, SMTP, Instagram Graph API
```

One origin serves everything, so the session cookie is first-party and no CORS is needed in production. In development the Next.js server forwards `/api` and `/uploads` to the API (`apps/web/src/proxy.ts`, address from `API_INTERNAL_URL`).

## Packages

| Package | Responsibility | Depends on |
| --- | --- | --- |
| `@iris/shared` | Types, Zod schemas, prices and shipping, phone and Arabic text normalisation, permissions, SEO, analytics calculations | — |
| `@iris/database` | Prisma client, mapping between rows and the shared catalog shapes, starter catalog and seeding | shared |
| `@iris/api` | HTTP API, sessions, business workflows, files, e-mail, Instagram | shared, database |
| `@iris/web` | Storefront and admin UI. Never touches the database | shared |

A business rule lives once, in `@iris/shared`, so the cart total the customer sees is computed by the same function the server charges with. The server never trusts prices or totals sent by the browser.

## API

Modules under `apps/api/src/modules`: `auth`, `catalog`, `orders`, `staff`, `instagram`, `uploads`, `analytics`, `system`, `health`, `notifications`.

Request path: security headers and body limits (`app.setup.ts`) → CSRF guard → authentication guard (**every route is private unless marked public**) → permission check → Zod validation of the input → service → one response envelope (`{ ok: true, … }` or `{ ok: false, error }` with an Arabic message). Unexpected errors are logged with a request id and answered with a generic message.

Writes that must be consistent run in one database transaction:

- **Order creation** takes an advisory lock per phone number, locks the product rows in id order (`SELECT … FOR UPDATE`), checks limits and stock, prices the lines from the database, reserves stock and stores the order. Two buyers of the last piece cannot both succeed. An `Idempotency-Key` makes a retried request return the first order.
- **Status changes** lock the order and its products; cancelling or returning releases stock, reinstating reserves it again.
- **Catalog edits** are serialised by a lock and keep snapshots of the previous catalog (the last 30 per kind of change).

## Web

- App Router. Storefront pages are rendered on the server from the public catalog, so titles, descriptions, structured data and product content are in the first response.
- Interactive parts (cart, search, checkout, admin) are client components; TanStack Query keeps the catalog and admin data fresh.
- The cart and wishlist are stored in the browser; there are no customer accounts.
- Desktop and phone layouts are separate designs, as before.
- `proxy.ts` sets a per-request nonce Content-Security-Policy and the other security headers.

## Security

| Topic | Implementation |
| --- | --- |
| Passwords | Argon2id; common, repeated, sequential and username-containing passwords are rejected |
| Sessions | Random token in an `HttpOnly`, `SameSite=Strict` (`Secure` on HTTPS) cookie, 14 days; only its SHA-256 is stored; ended by password change, disabling or logout |
| Authorisation | Owner and staff; staff have `none/view/edit` per section (orders, products, categories, settings) |
| CSRF | Required `X-Requested-With: iris` header plus `Origin` check |
| Injection | Prisma parameterised queries; all input validated with Zod; React escaping; JSON-LD is escaped |
| Rate limits | Global per client, and database-backed limits for login, setup, reset, orders and tracking |
| Uploads | Type decided by the file's magic bytes, size limits, random names, served with fixed content types |
| Secrets | Environment only; the Instagram token is encrypted with AES-256-GCM using `APP_SECRET`; logs redact credentials |
| Containers | Non-root, read-only file system, no added capabilities for API and web; the database has no published port |

## Operations

- `GET /api/v1/health/live` (process) and `/health/ready` (database and upload folder) feed the container health checks.
- Structured JSON logs on standard output, rotated by Docker.
- Migrations and seeding run in a one-shot `migrate` service before the API starts.
- The `backup` service dumps the database and archives uploads every night.

## Decisions

| Decision | Reason |
| --- | --- |
| Opaque database sessions, not JWT | Instant revocation, no token secrets in the browser |
| One origin behind Caddy | Simplest correct cookie and CSRF model |
| WhatsApp stays click-to-chat links | The store never sent automatic messages; adding the Business API is a product decision with its own account and cost |
| E-mail for new orders only when SMTP is configured, sent after the order is saved | A mail problem must never lose or block an order |
| Uploads on a volume, not object storage | One server; the volume is backed up nightly |
| Images are not re-processed | Owner and Instagram pictures are shown exactly as uploaded, as before |
