# Iris store — deployment runbook (owner-owned hosting)

Goal: put **آيريس ستور** on the internet at its own domain, findable on Google, running on accounts that belong to the **shop owner**, so nothing depends on the developer afterwards.

This runbook is for the developer who guides the owner. The owner-facing summary is [`HANDOVER-AR.md`](HANDOVER-AR.md); copy-paste prompts for Claude are in [`PROMPTS.md`](PROMPTS.md); test results are in [`SECURITY-REPORT.md`](SECURITY-REPORT.md). The Arabic day-to-day manual is [`../DEPLOY.md`](../DEPLOY.md).

---

## 0. The decision in one page

| Question | Recommendation | Why |
| --- | --- | --- |
| Where does it run? | **Shared hosting with PHP and Apache or LiteSpeed (cPanel or equivalent such as Hostinger's hPanel), bought by the owner** | It is the build this project was designed for. No database, no Node server, no monthly build. Data is plain files the owner can download. Any other PHP host can replace it in minutes. |
| Netlify? | **Trial/preview only** | The free plan is a pool of monthly credits (about 300; bandwidth costs roughly 20 credits/GB, so a few thousand visits can use it up), uploads are limited to ~5 MB through functions, and data lives in Netlify Blobs rather than in files the owner can see. Fine for showing a client; wrong for a shop that must "just run". |
| VPS / own server? | **No** | Someone must patch, secure and monitor it. That contradicts "independent of the developer". |
| AWS? | **Supported when the owner chooses it** ([`AWS-DEPLOYMENT.md`](AWS-DEPLOYMENT.md)) | One CloudFormation stack: EC2 with automatic OS security updates, the PHP backend in a hardened container with a fixed PHP (PHP2Shell closed), encrypted storage, daily snapshots and S3 backups, e-mail alarms, no SSH. About USD 20–25 a month. Still a server: someone reads the alarms and refreshes the pinned images. |
| Domain | **A `.com` registered in the owner's own registrar account** | `.iq` costs roughly USD 150–650 a year and needs company paperwork. A `.com` is cheap and works everywhere. |
| Who owns what | **Everything under the owner's email, phone (2FA) and payment method** | See §9. |

What the developer (and Claude) can and cannot do:

- **Cannot / should not:** create the owner's accounts, enter the owner's passwords, or pay. Do these with the owner at their own screen.
- **Can:** build the upload package, tell the owner exactly where to click, and verify the live site read-only.

---

## Q. Namecheap shared hosting (cPanel): requirements, install, update, backup

The short path for a shop on a Namecheap shared-hosting plan (the same steps work on any cPanel host). `npm run package` writes two files into `release/`:

| File | Use it for |
| --- | --- |
| `iris-store-hosting.zip` | **First install.** Contains `api/config.php`. |
| `iris-store-update.zip` | **Every later update.** The same site **without** `api/config.php`, so the owner's settings can never be overwritten. |

Neither contains customer data, orders, uploads, sessions or a password. `api/config.php` ships with `admin_password` = `CHANGE-ME`, and the admin refuses every login until the owner replaces it. Both zips use relative paths, files 644 and folders 755, and are checked by the build itself (`npm run package:verify` repeats the check).

### Q1. Exact requirements

| Item | Requirement |
| --- | --- |
| Plan | Any Namecheap shared-hosting plan with **cPanel** (no database, cron, SSH or Node needed). About 30 MB for the site (380 files), plus photos and videos; 1 GB is comfortable. |
| PHP | **8.3 or newer at a patched release: 8.3.36, 8.4.27, 8.5.12** (8.2.35 also has the PHP2Shell fix). Chosen per domain in cPanel → **Select PHP Version** (or MultiPHP Manager). Tested here on 8.3.36, 8.4.27 and 8.5.12. If the panel only offers an older build, ask support for the fix in writing ([`SECURITY-REPORT.md`](SECURITY-REPORT.md) §4) before launching. |
| PHP extensions | Nothing beyond the defaults: the code uses core PHP only (`json`, `session`, `pcre`, `hash`, `filter`, `standard`). Keep **mbstring**, **curl** and **openssl** ticked (Arabic string length; Instagram import). `gd` and `fileinfo` are not used. Order e-mails use PHP `mail()` (optional). |
| Web server | Apache or LiteSpeed reading `.htaccess` (`AllowOverride All`): `mod_rewrite`, `mod_headers`, `mod_mime` required; `mod_setenvif` and `mod_deflate` recommended. |
| Location | The **root of a domain** (`public_html` of the primary domain, or the document root of an add-on domain), never a sub-folder. |
| SSL | A certificate for the domain and `www`. Namecheap shared hosting does **not** use cPanel AutoSSL: it issues its own certificate (free for the first year, then a paid renewal) through the **Namecheap SSL** plugin in cPanel. Other cPanel hosts usually offer free AutoSSL. |
| Permissions | Folders 755, files 644. `api/data` and `uploads` must be writable by PHP: on cPanel PHP runs as the account user, so the extracted defaults work. If `?r=health` says `"writable":false`, set those two folders to 775. |
| Upload limits | `api/.user.ini` raises them to 42 MB (videos). If the host's PHP options override it, set `upload_max_filesize` ≥ 42M and `post_max_size` ≥ 48M in Select PHP Version → Options. |
| Outbound HTTPS | Only needed for the Instagram import. |

### Q2. Install (about 15 minutes, owner at their own screen)

1. cPanel → **File Manager** → **Settings** → tick **Show Hidden Files (dotfiles)** → Save. (Without it `.htaccess` is not shown and is easy to lose.)
2. Open `public_html`. Delete only the host's placeholder page (a default `index.html` or `default.html`). Leave `cgi-bin` alone.
3. **Upload** `iris-store-hosting.zip`, right-click → **Extract** (to `/public_html`), then delete the zip. Check that `index.html`, `.htaccess`, `api/`, `assets/`, `uploads/` and `vendor/` sit **directly** in `public_html` (not inside another folder).
4. **Now** select the PHP version: cPanel → **Select PHP Version** → choose 8.3 or newer → **Set as current**. Do it after extracting: cPanel usually stores the choice as a few lines inside `public_html/.htaccess`, and extracting the zip replaces that file. If the panel already shows the right version, switch to another and back so the lines are written again. On the **Extensions** tab keep mbstring, curl, openssl ticked.
5. Open `api/config.php` (right-click → **Edit**). **The owner** replaces `CHANGE-ME` with a strong password (8+ characters, not a common one, not containing the login name) and, optionally, writes `notify_email`. Leave `site_url` empty for now. Save. Nobody else should see this password.
6. Open `https://<domain-or-temporary-url>/api/index.php?r=health`. Expect `"ok":true`, `"writable":true`, `"uploads":true`, `"passwordSet":true`, `"config":true`, `"siteUrl":""`.
7. Open `/admin`, log in as `owner`. The home page must show a grey line «نسخة PHP على الاستضافة: 8.3.x» and **no red notice**. A red notice means the PHP is not patched: stop and use the message inside it with Namecheap support.
8. In **Settings** set WhatsApp, Instagram, delivery fee and branding. Keep or edit the starter products. Place one test order from a phone, confirm it in the admin, then cancel it (the stock returns).

### Q3. Go live (domain, SSL, indexing)

1. Point the domain at the hosting: at Namecheap, Domain List → **Manage** → Nameservers → **Namecheap Web Hosting DNS** (for a domain registered elsewhere use the nameservers Namecheap gives for the hosting). It is the account's primary domain, so no cPanel step is needed; an extra domain is added in cPanel → Domains with the document root `public_html`.
2. Namecheap: cPanel → **Namecheap SSL** → check that the certificate is installed (it is normally issued by itself once the domain points at the hosting). Other cPanel hosts: **SSL/TLS Status** → **Run AutoSSL**. Wait until the domain **and** `www` show a valid certificate and `https://domain` opens without a warning. Put the renewal date in the owner's calendar.
3. Edit `api/config.php`: `'site_url' => 'https://yourdomain.com'` (exactly what customers type; no trailing slash).
4. Edit `.htaccess` (File Manager → Edit): remove the leading `# ` from the three lines under «تحويل كل الزيارات إلى HTTPS». **Only after step 2 works**, or the site will not open.
5. Check: `http://yourdomain.com` redirects to `https://`; `https://www.yourdomain.com` redirects to the address in `site_url`; `?r=health` shows that `siteUrl`; `/robots.txt` has a `Sitemap:` line and no bare `Disallow: /`; `/sitemap.xml` lists the visible products. Then §7 (Google Search Console).

### Q4. Update (every later release)

Developer: build with the **production** address so the update keeps the HTTPS redirect (the update replaces `.htaccess`, and that is where the redirect lives):

```bash
IRIS_SITE_URL=https://yourdomain.com npm run package
```

Owner (10 minutes):

1. Make a backup first (Q5).
2. File Manager (hidden files visible) → `public_html` → **Upload** `iris-store-update.zip` → right-click → **Extract**, accept overwriting → delete the zip.
3. Select the PHP version again (Q2 step 4) and make sure the admin home page shows the grey PHP line, not a red notice.
4. Open the home page, a product page and `/admin`.

| Replaced by an update | Never touched by an update |
| --- | --- |
| `index.html`, `assets/`, images, fonts, `vendor/`, `.htaccess`, `api/*.php`, `api/inc/`, `api/.user.ini`, `api/seo-pages.json`, `api/data/catalog.seed.json` (used only until the owner first saves a catalog) | `api/config.php`, everything the shop wrote in `api/data/` (orders, customers, catalog, staff, password hash, Instagram token, sessions, backups) and every file in `uploads/` |

Verified: the update zip was extracted over a live copy holding 10 orders, a changed owner password, a staff account, an uploaded image and changed settings; all 27 data and config files were byte-identical (SHA-256) afterwards and every function still worked. **Never extract `iris-store-hosting.zip` over a live shop**: it carries `api/config.php` and would reset `site_url` (indexing off), `notify_email` and `trusted_ip_header`.

### Q5. Backup and restore

What to keep: `api/data/` (orders and customer phone numbers, catalog, staff, hashed owner password, Instagram token, automatic catalog copies), `uploads/`, and `api/config.php`. Not needed: `api/data/sessions/` and `api/data/ratelimit.php`.

- **Back up (monthly and before every update):** File Manager → select `api/data` and `uploads` → **Compress** (zip) → **Download**; download `api/config.php` too. Or cPanel → **Backup** → download a Home Directory backup. Namecheap's own backups depend on the plan: do not rely on them alone. The downloads contain customers' phone numbers, so keep them private.
- **Automatic safety nets in the shop:** every catalog save keeps a dated copy (the last 30) in `api/data/backups/`; «إعادة ضبط المتجر» first writes `api/data/backups/reset-….php` with the catalog, orders and staff.
- **Restore after a disaster or on a new host (tested):** do the install (Q2 steps 1–4), skip step 5, then upload the backup zip into `public_html`, **Extract** (it overwrites `api/data`, `uploads`, `api/config.php`), and select the PHP version again. Result in the test: all orders (and tracking by number + phone), settings, staff accounts, the changed owner password and uploaded photos were back.
- **Undo a bad catalog edit (tested):** File Manager → `api/data/backups/` → copy the newest good `catalog-….php` over `api/data/catalog.php`.
- **After an accidental reset:** ask the developer; `reset-….php` holds the catalog, orders and staff as JSON.
- **Forgot the owner password (tested):** delete `api/data/auth.php`; the password in `api/config.php` works again; change it at once in Settings → حسابي.

### Q6. What was and was not tested

Tested on real Apache 2.4.69 with `mod_php` 8.3.36 (all suites, including the active security scan with malicious uploads), and the API contract on the PHP 8.4.27 and 8.5.12 built-in server with no warnings or deprecations. **Not** run on a real Namecheap account: that stack is LiteSpeed Enterprise with CloudLinux (CageFS) and a web firewall. Every `.htaccess` directive is standard and wrapped in `IfModule` where optional, but the first launch on the real account is the actual test: run the live-safe scripts of §2 against it. If a firewall rule blocks photo upload (403), ask support to whitelist that rule for the domain instead of turning the firewall off.

---

## 1. Choosing the host (checklist for any provider)

Ask the provider (or read the plan page) and tick all of these **before paying**:

- [ ] **A PHP release that contains the PHP2Shell fix (CVE-2026-109618 / CVE-2026-109619, two critical remote-code-execution flaws in PHP itself, October 2026): 8.2.35, 8.3.36, 8.4.27, 8.5.12 or newer**, selectable in the panel, **or a written statement from the provider that their PHP 8.1-or-older build carries the backport**. Do not launch on an unfixed PHP; the fix cannot be made from inside the shop's code. Ask which PHP handler the account uses (mod_php is the most exposed). Details and a ready support message: [`SECURITY-REPORT.md`](SECURITY-REPORT.md) §4.
- [ ] Apache or LiteSpeed with `.htaccess` enabled (`AllowOverride All`) and the modules `mod_rewrite`, `mod_headers`, `mod_mime`; `mod_setenvif` recommended.
- [ ] Free SSL certificate (AutoSSL / Let's Encrypt) that renews itself.
- [ ] A file manager or FTP, and the ability to set folder permissions (755).
- [ ] At least 1 GB of disk (the package is about 30 MB; photos and videos grow).
- [ ] PHP `mail()` works (order notifications), PHP `curl` or `allow_url_fopen` (Instagram import), `upload_max_filesize` can be raised through `.user.ini` (videos).
- [ ] Automatic backups, or at least a backup button.
- [ ] Data-centre location. For customers in Iraq, a European or Gulf data centre is fine; ask whether the provider has one in Iraq and what the connectivity is like.

Payment is the practical constraint in Iraq:

| Owner can pay with | Pick | Notes |
| --- | --- | --- |
| International Visa/Mastercard or PayPal | A mainstream shared-hosting provider (for example Namecheap with cPanel, or Hostinger with hPanel). Compare current prices and renewal prices. | Cheapest and simplest. Renewal price is often higher than the first-year price; write it in the handover sheet. |
| Only local methods (ZainCash, Qi, bank, cash) | A local provider that accepts them. One lead from research: IQ-Hosting (Baghdad, cPanel); verify its payment options, PHP version and backups before buying. | Check the checklist above; some local plans are limited. |
| Not sure | Ask the owner to try paying the first small invoice themselves before anything is built around that provider. | Never pay with the developer's card. |

Optional later: Cloudflare (free) in front of the site. If used, set SSL mode to **Full (strict)**, and set `trusted_ip_header` in `api/config.php` (see §8) so the rate limits see real visitor addresses. Cloudflare's WAF rules for PHP2Shell are a stopgap: they only protect an origin that accepts traffic from Cloudflare alone, so the host's PHP must be fixed regardless.

---

## 2. Developer machine: verify before touching the host

From the project folder on the developer machine:

```bash
npm ci
```

```bash
npm run check
```

```bash
node scripts/qa/api-contract.mjs
```

The full pre-launch suite runs against a packaged copy served by PHP (local) or on a **staging** copy on the real host. These scripts create data and reset the store, so **never point them at the live shop**:

| Script | What it proves | Safe on the live shop? |
| --- | --- | --- |
| `npm test` | Unit tests for the security and business rules + the API contract on the TypeScript core (no server needed) | Yes (offline) |
| `npm run package:aws` then `node scripts/qa/aws-stack.mjs` | Every suite below against the AWS containers (Caddy + PHP 8.4) started locally with Docker; same as CI | Yes (local only) |
| `node scripts/qa/api-contract.mjs <base> owner <password>` | Whole API contract: auth, permissions, orders, uploads, reset | **No** (resets the store) |
| `node scripts/qa/flow-purchase.mjs <base>` | Customer buys on desktop and mobile | **No** (places orders) |
| `node scripts/qa/flow-owner-store.mjs <base> <password>` | Owner adds category/product, customer orders, owner confirms | **No** |
| `node scripts/qa/sweep-routes.mjs <base> [password]` | Every page opens without console, CSP or network errors | Yes (reads pages; with a password it also opens admin pages) |
| `node scripts/qa/seo-check.mjs <base> [siteUrl]` | Titles, canonical, structured data, sitemap, robots, 404s, server/browser parity | Yes (reads only) |
| `node scripts/qa/vendor-scan-check.mjs <base>` | Photo-scanner files load from the shop itself under the real CSP | Yes |
| `node scripts/qa/security-scan.mjs <base>` | Exposed files, headers, CORS/CSRF, TLS, secrets in JavaScript | Yes (passive) |
| `node scripts/qa/security-scan.mjs <base> --owner owner:<password>` | + login cookies, stored-XSS, malicious uploads | **Staging only** (creates and removes a test product and order) |

Everything above passed on the build in this branch on real Apache 2.4 with PHP 8.3.36 (and the TypeScript core for the in-process contract); see [`SECURITY-REPORT.md`](SECURITY-REPORT.md) for numbers. Run the HTTP suites against a patched PHP only (8.2.35, 8.3.36, 8.4.27, 8.5.12 or newer).

Local Apache test (optional, needs Docker): mount `release/hosting` into `php:8.3-apache`, run `a2enmod rewrite headers setenvif`, set `AllowOverride All`, then run the scripts above against it. This is how the `.htaccess` rules were verified.

---

## 3. Stage 1 — owner prepares accounts (with the owner at their own screen)

1. **A dedicated email** for the shop (for example a new Gmail address owned by the owner). Everything below is registered to it.
2. **A password manager** (Google Password Manager, Bitwarden, or paper in a safe place) and **2-step verification on the owner's phone** for: the email, the registrar, the host, Google Search Console. The developer is never a second factor.
3. **Payment method** the owner controls.
4. Decide the **domain name** (short, Latin letters, easy to say on Instagram, for example `irisstore.com`; check availability at the registrar).

Write nothing secret in chat, email or this repository.

## 4. Stage 2 — buy the domain and hosting in the owner's name

1. **Domain**: register it at a registrar in the owner's account. Owner = registrant = billing contact = admin contact. Turn on **auto-renew**, **WHOIS privacy**, **registrar lock**, and 2FA. Keep the domain registrar account separate from the host if the owner can manage two logins; it makes changing host trivial. One account at one vendor is also acceptable if it is the owner's.
2. **Hosting plan**: buy it under the same email, with the owner's payment method. Turn on 2FA. Note the **renewal date and price** in the handover sheet.
3. In the host panel choose **PHP 8.3 or newer** for the domain (MultiPHP Manager / Select PHP Version), at a patched release (8.3.36, 8.4.27, 8.5.12; 8.2.35). Do this **after** the package is extracted (Q2 step 4): cPanel usually keeps the choice in `public_html/.htaccess`, and extracting the package replaces that file.
4. If the host gives a temporary URL (for example `https://server-12345.provider.com/~account/`), keep it for testing. The shop must be at the **root** of a domain or subdomain, not in a sub-folder.

## 5. Stage 3 — staging upload and first checks (before the real domain is live)

1. Build the package with **no domain** (so Google cannot index the temporary address):

   ```bash
   npm run package
   ```

   Output: `release/iris-store-hosting.zip` (first install) and `release/iris-store-update.zip` (later updates, no `api/config.php`). The build checks its own output (no runtime data, no secrets, CSP matches `index.html`, permissions 644/755) and fails if anything is wrong; `npm run package:verify` repeats the check. If the owner wants the owner password already inside the package, run the command with `IRIS_ADMIN_USER` and `IRIS_ADMIN_PASSWORD` set in the shell; otherwise the owner types it in `config.php` (preferred: the developer never sees it).

2. In the host's **File Manager** (hidden files visible): open `public_html`, upload the zip, **Extract**, delete the zip. Check that `index.html`, `.htaccess`, `api/`, `assets/`, `uploads/`, `vendor/` sit directly in `public_html`. **Then** select the PHP version for the domain (§4 step 3).
3. Open `api/config.php` with the editor. **The owner** sets `admin_password` to a strong password (8+ characters, not common) and, optionally, `notify_email`. Leave `site_url` empty for now.
4. Folder permissions: `api/data` and `uploads` must be writable (755 on most hosts).
5. Open `https://<temporary-url>/api/index.php?r=health`. Expect `"ok":true`, `"writable":true`, `"uploads":true`, `"passwordSet":true`, `"config":true` and `"siteUrl":""`. (`"config":false` means `api/config.php` is missing: the update package was used on a new host; copy `api/config.php` from the first-install package.) The PHP version is not shown here; the owner sees it on the admin home page after login: a grey line with the version when it is patched, a red notice when it is not.
6. Open `https://<temporary-url>/robots.txt`. Expect `Disallow: /`: indexing is deliberately off until `site_url` is set.
7. Log in at `/admin`. **If a red notice about PHP2Shell appears on the home page, stop: ask the host to update PHP (the notice contains a ready message) before going further.** Then in **Settings** set WhatsApp, Instagram, delivery fee, branding. Decide the starting catalog: keep the starter products (15 visible, 2 drafts) or run **Settings → Reset → blank**.
8. Run the live-safe checks from the developer machine:

   ```bash
   node scripts/qa/security-scan.mjs https://<temporary-url>
   ```

   ```bash
   node scripts/qa/seo-check.mjs https://<temporary-url>
   ```

   ```bash
   node scripts/qa/sweep-routes.mjs https://<temporary-url>
   ```

9. Place one test order from a phone, confirm it in the admin, cancel it (the stock returns).

If anything fails, see §11.

## 6. Stage 4 — attach the real domain and turn indexing on

1. At the registrar/host, point the domain at the host (host nameservers, or an `A` record to the host's IP plus `www` as `CNAME` to the domain). Wait until `https://domain` opens the shop.
2. In the host panel issue/refresh the **SSL certificate** (AutoSSL) for the domain **and** `www`. Wait until the padlock shows without warnings.
3. Edit **two things** on the host (no rebuild needed):
   - `api/config.php`: set `'site_url' => 'https://irisstore.com'` (the exact address customers type, no trailing slash, no `www` unless that is your choice).
   - `.htaccess`: remove the leading `#` from the three lines under «تحويل كل الزيارات إلى HTTPS».

   Alternative for a developer-run launch: rebuild with `IRIS_SITE_URL=https://irisstore.com npm run package` (it also turns the HTTPS redirect on, so only after SSL works) and extract **`iris-store-update.zip`** over the staging copy: it cannot touch `api/data/`, `uploads/` or the owner's `api/config.php`, so then `site_url` is set by hand in `config.php` as above. Whatever you do, build every later update with the same `IRIS_SITE_URL`, because the update replaces `.htaccess` and the HTTPS redirect lives there.
4. Verify:

   ```bash
   node scripts/qa/security-scan.mjs https://irisstore.com
   ```

   ```bash
   node scripts/qa/seo-check.mjs https://irisstore.com https://irisstore.com
   ```

   ```bash
   node scripts/qa/sweep-routes.mjs https://irisstore.com
   ```

   Also check by hand:
   - `https://irisstore.com/api/index.php?r=health` shows `"siteUrl":"https://irisstore.com"`.
   - `http://irisstore.com` redirects to `https://`. `https://www.irisstore.com` redirects to the address in `site_url`.
   - `https://irisstore.com/robots.txt` lists the `Sitemap:` line; `https://irisstore.com/sitemap.xml` lists products.
   - Paste a product link in WhatsApp: it shows the product name, price text and photo.
   - [PageSpeed Insights](https://pagespeed.web.dev/) for the home page on mobile.

## 7. Stage 5 — Google

All with the **owner's** Google account.

1. [Google Search Console](https://search.google.com/search-console) → **Add property → Domain** → enter `irisstore.com`. Google gives a `TXT` record; add it in the DNS panel (registrar or host, wherever DNS is managed) and press **Verify**. (If DNS is awkward, use *URL prefix* and upload the small HTML file Google gives to `public_html`.)
2. **Sitemaps** → submit `sitemap.xml`. Expect status *Success* and the number of discovered pages (home, categories, visible products, static pages).
3. **URL Inspection** → paste the home page and one product page → *Test live URL* → *Request indexing*.
4. [Rich Results Test](https://search.google.com/test/rich-results) on one product page: expect *Product* and *Breadcrumb* detected, price in IQD.
5. Optional: [Bing Webmaster Tools](https://www.bing.com/webmasters) (import from Search Console); Google Business Profile if the shop has a service area or storefront; put the link in the Instagram bio and in post captions.
6. Expect discovery within days and branded searches («آيريس ستور») soon after; ranking for generic searches takes weeks to months and is not guaranteed. The `site:irisstore.com` search shows what Google already has.

If Search Console reports *Blocked by robots.txt* or *Excluded by noindex*, `site_url` is empty or wrong: fix `api/config.php`.

## 8. `api/config.php` reference (the only file the owner edits on the host)

| Key | Meaning |
| --- | --- |
| `admin_username`, `admin_password` | Owner login. After the first login the password is stored hashed and changed from **Settings → My account**. |
| `site_url` | The public address. **Empty = indexing off** (every page `noindex`, `robots.txt` blocks all). Set it when the domain and SSL work. |
| `notify_email` | Receives an email for each new order (PHP `mail()`; check the spam folder; mail sent from `no-reply@<your domain>`). |
| `trusted_ip_header` | Leave empty. Behind Cloudflare use `HTTP_CF_CONNECTING_IP`; check that `?r=health` shows a different `clientIp` from different phones. |

## 9. Stage 6 — independence checklist (sign it with the owner)

| Item | Owner holds it |
| --- | --- |
| Email address used for every account | ☐ password, ☐ recovery phone |
| Domain registrar account | ☐ login, ☐ 2FA, ☐ auto-renew on, ☐ renewal date |
| Hosting account (panel + billing) | ☐ login, ☐ 2FA, ☐ renewal date and price |
| Shop admin login (`/admin`) | ☐ owner password changed by the owner, ☐ staff accounts only for people the owner chose |
| Google Search Console | ☐ owner is *Owner*; the developer is not listed (or is removed) |
| Instagram connection (optional) | ☐ owner's own Meta developer app and token |
| Source code | ☐ zip of the repository handed over; ☐ GitHub repository transferred to, or copied into, an account the owner controls (or the zip is the only copy) |
| Deployable package | ☐ `release/iris-store-hosting.zip` and the build command stored with the owner |
| Backups | ☐ host backups on; ☐ owner downloaded `api/data` and `uploads` once |
| Third-party services at run time | ☐ none (fonts, photo scanner, scripts are all served from the shop itself) |
| Developer access | ☐ no panel logins, no SSH, no file-manager sessions, no GitHub/Netlify membership left behind |
| Netlify trial site | ☐ deleted (it is `noindex`, but it is a copy under the developer's account) |

The shop runs without any account of the developer's and without Claude: Claude is a development tool, not part of the running site.

## 10. Day-2 operations

- **Backups**: enable the host's automatic backups. In addition, once a month download `api/data/`, `uploads/` and `api/config.php` (zip in File Manager → Download). Orders and customer phone numbers are in `api/data/orders.php`: treat those downloads as private. Exact steps, and the restore that was tested: Q5.
- **Updating the site**: build with the same `IRIS_SITE_URL` as production, upload **`iris-store-update.zip`** (it has no `api/config.php`, `api/data/` data or `uploads/` content, so nothing of the owner's can be overwritten), extract, then re-select the PHP version. Never extract `iris-store-hosting.zip` over a live shop. Exact steps: Q4.
- **Forgot the owner password**: delete `api/data/auth.php`; the password in `api/config.php` works again (tested). Staff passwords are reset by the owner in the Staff page.
- **Moving to another host**: download `public_html` completely, upload it to the new host, set the PHP version, point the domain, issue SSL. No code or database to migrate.
- **Monitoring**: the owner can add a free uptime monitor (for example UptimeRobot) on the home page and on `/api/index.php?r=health`.
- **Renewals**: domain and hosting auto-renew on; calendar reminder one month before each.

## 11. When something is wrong

| Symptom | Cause and fix |
| --- | --- |
| Red PHP2Shell notice on the admin home page | The host's PHP lacks the fix for CVE-2026-109618/109619 (or is a backport the version number hides). Send the message in the notice or in [`SECURITY-REPORT.md`](SECURITY-REPORT.md) §4 and get a written answer; if the host cannot update, move. |
| 403 when uploading a photo or video | Something in front of the shop (proxy, WAF) strips the session cookie or changes the request type. The shop accepts multipart only on `/api/index.php?r=upload` with the session cookie; check Cloudflare/WAF rules. |
| 500 error on every page after editing `.htaccess` | Restore the uploaded `.htaccess`; a character was changed. Re-extract it from the zip. |
| After an update the PHP version changed (or the red PHP notice came back) | The update replaced `.htaccess`, which is where cPanel stores the PHP choice. Select the PHP version again (Q4 step 4). |
| `?r=health` shows `"config":false` and admin login says the password is not set | The update package was extracted on a host that never had `api/config.php`. Open `iris-store-hosting.zip` on your computer, take only `api/config.php` from it, upload that single file into `public_html/api/`, then edit it (Q2 step 6). |
| 500 error right after extracting the zip, only on `.php` files | The host rejects world-writable files or folders (suPHP / LiteSpeed strict mode). The packages carry 644/755; if a tool changed them, set files to 644 and folders to 755 (File Manager → Change Permissions). |
| Inner pages show the host's 404 | `.htaccess` missing (hidden files off in File Manager when uploading) or `mod_rewrite` disabled. |
| `?r=health` says `"writable":false` | Set `api/data` and `uploads` to 755 (or 775/777 if the host runs PHP as another user). |
| Google shows nothing after two weeks | `site_url` empty or wrong, `robots.txt` says `Disallow: /`, Search Console never verified, or the sitemap was not submitted. Use URL Inspection on the home page. |
| WhatsApp link preview has no photo | The preview is cached; add `?v=2` to the link, or use Facebook's Sharing Debugger to refresh. |
| Order emails never arrive | Check spam; confirm `notify_email`; the host may block `mail()`; use the order list in the admin as the source of truth. |
| «محاولات كثيرة خاطئة» | Login is locked for 15 minutes after repeated mistakes. |
| Everyone sees "too many orders" | The host/CDN shows one address for all visitors: set `trusted_ip_header` (§8). |
| Photo scanner in Instagram import fails | The browser is very old (no WebAssembly SIMD). Use a current Chrome, Edge, Safari or Firefox. |
| Infinite HTTPS redirect | A proxy terminates HTTPS (Cloudflare "Flexible"). Use SSL mode Full (strict). |

## 12. Known limits (details in the security report)

- Draft (hidden) products and coupon codes are readable through the public catalog API; do not treat hidden as secret.
- The admin login has rate limits but no second factor; choose a strong password and protect the owner's email.
- Data is stored in files under the owner's hosting account; the host's account security (2FA, backups) is the real safety net.
- Online payment is not implemented: the server accepts cash on delivery only.
