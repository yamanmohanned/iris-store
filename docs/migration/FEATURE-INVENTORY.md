# Feature inventory and migration map

Audit date: 2026-12-11. Source of truth for behaviour: branch `claude/website-deployment-hosting-847165`
(commit `46e2e8e`, open pull request #18), which contains every finished feature. It was backed up locally as
`backup/pre-migration-2026-12-11` before any change.

## Branches and worktrees

| Branch | What it holds | Used here |
|---|---|---|
| `main` (`340551f`) | PRs #1–#3. Missing analytics, new categories, storefront polish, safe cPanel packaging | No (outdated) |
| `claude/website-deployment-hosting-847165` | Release candidate: `main` + PRs #8, #17, analytics and packaging | **Yes — base of the migration** |
| `claude/manager-account-gaps-c37f56` | Original analytics/packaging commits (already re-applied in the release candidate; one test file differs) | Covered |
| `claude/php-nodejs-nestjs-migration-477264` + 16 uncommitted files in its worktree | Earlier NestJS port keeping file storage and the PHP URL contract | Reference only. Taken from it: the first-run owner setup screen (requested by the owner on 2026-12-10) |
| `claude/nifty-turing-csz4ep` | An older, unrelated Next.js/Drizzle store with a different feature set | No — never became the product |
| "first commit" worktrees with untracked files | Early snapshots of the same project | No — left untouched |

No uncommitted change in any worktree was modified or discarded.

## Storefront (public, Arabic, RTL)

| Feature | Old implementation | New implementation |
|---|---|---|
| Home (separate desktop and phone designs) | `pages/store/home`, `pages/mobile/home` | `apps/web` route `/` |
| Collections, including virtual «all» and «offers» | `pages/store/collection`, `mobile/collection` | `/collections/[slug]` |
| Product page: gallery, video, swatches, custom colours, sizes | `ProductView`, `ProductMobile` | `/products/[slug]` |
| Phone categories tab | `CategoriesTab` | `/categories` |
| Search with Arabic normalisation | `SearchPage`, `MobileSearch`, `SearchOverlay` | `/search` + shared `normalizeArabic` |
| Cart (browser-stored), coupon, free-shipping progress, mini-cart drawer | `state/cart` | Client cart; totals from `@iris/shared` (same function as the server) |
| Quick add sheet, wishlist | `QuickAddSheet`, `WishlistPage` | Kept |
| Checkout: contact → delivery → payment (COD only) → review | `CheckoutPage` | `/checkout/[[...step]]` |
| Order success and tracking by order number + phone | `OrderSuccess*`, `TrackOrderPage` | `/order-success/[orderId]`, `/track-order` |
| Account hub (no customer accounts) | `AccountHub` | `/account` |
| About, FAQ, contact, four policy pages, 404 | `pages/store/content` | Same routes |
| WhatsApp and Instagram links, help widget | `lib/contact`, `ChatWidget` | Kept; links come from store settings |
| Branding: logo, dark logo, tint, wordmark, fonts | `BrandingRuntime` + boot script | Rendered by the server in the first response |

## Admin

| Feature | Access | New API |
|---|---|---|
| Sign in / out, change own password | anyone | `/api/v1/auth/*` |
| First-run owner account (new, from the earlier NestJS work) | setup code | `/api/v1/setup` |
| Overview | signed in | catalog + orders |
| Orders: filter, search, details, status change, WhatsApp the customer | `orders` view/edit | `/api/v1/admin/orders` |
| Categories: add, edit, order, hide, delete with product move | `categories` view/edit | `/api/v1/admin/categories` |
| Products: add, edit, order, hide, delete, images, videos | `products` view/edit | `/api/v1/admin/products` |
| Instagram connect and import with in-browser people scan | connect: owner; import: `products` edit | `/api/v1/admin/instagram` |
| Store settings: delivery fee, free threshold, coupons, WhatsApp, Instagram, hero image | `settings` edit | `/api/v1/admin/settings` |
| Branding settings, font upload | `settings` edit | same |
| Staff accounts, permission presets | owner | `/api/v1/admin/staff` |
| Owner analytics: sales, customers, inventory | owner | `/api/v1/admin/analytics/*` |
| Reset store (password + typed phrase) | owner | `/api/v1/admin/system/reset` |

## Business rules carried over

* Prices, discounts, shipping and totals are computed on the server from the database; browser prices are ignored.
* Only cash on delivery is accepted.
* Order limits: 10 per line, 50 pieces per order, 30 lines, 12 orders per hour per address,
  3 unconfirmed orders per phone per 24 hours.
* Creating an order reserves stock. Cancelling or returning releases it; moving back reserves it again (never below 0).
* Iraqi phone numbers are normalised to `07XXXXXXXXX`.
* Tracking returns status, items and amounts only — never name or address; limited per address and per phone.
* Delivery: one flat fee plus an optional free-shipping threshold; eight governorates offered at checkout.
* Coupons: code `A–Z 0–9 _ -` (2–24), 1–90 percent.
* Password policy: 8–128 characters, no common, repeated, sequential or username-containing passwords.
* Login limits: 8 per address and 20 per account per 15 minutes; reset: 5 per 15 minutes.
* Staff permissions: `orders`, `products`, `categories`, `settings` × none/view/edit; changes apply immediately;
  disabling an account or setting its password ends its sessions.
* Uploads are typed by content (magic bytes): images 8 MB, fonts 5 MB, video 40 MB.
* Search engines are blocked until the real site address is configured.
* Notification: e-mail to the owner for each new order, when configured.

### WhatsApp

The store has never sent WhatsApp messages automatically. "WhatsApp" is: click-to-chat links for customers,
and a prefilled message link for the admin on each order. Both are preserved. No WhatsApp Business API was added.

## Deliberately not migrated

| Item | Why |
|---|---|
| ~45 design mock-up screens (finance, suppliers, purchasing, chat, returns, OTP, onboarding…) | Development-only, filled with fake data, never part of the shipped store |
| Stitch design export and conversion scripts | Code generators for the old front end |
| Browser-only demo mode and Netlify functions | Hosting trials of the old architecture |
| PHP version warning, `.htaccess`, cPanel and AWS packaging | Belong to the old runtime |
| "Change the default password" screen | There is no default password any more |
