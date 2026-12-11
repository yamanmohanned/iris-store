# Iris store — security and quality report (pre-launch)

Branch `claude/iris-finalize-deploy-cecdee` (based on `claude/app-refinement-security-b6b04f` @ `3e18407`). First pass 2026-10-22; PHP2Shell follow-up the same day (section 4). **Penetration test and AWS pre-launch audit 2026-10-30 on branch `claude/security-assessment-aws-deploy-96c3cb` (section 6; findings F-19 to F-27).**

## 1. How it was tested

Final results were produced on **real Apache 2.4.69 + mod_php 8.3.36** (Docker `php:8.3-apache`, `.htaccess` active) and on the Node dev server / shared TypeScript core. PHP 8.3.36 contains the PHP2Shell fix; the portable PHP 8.5.11 used for the first pass does **not** (8.5.12 is the fixed release), so it is no longer used to serve anything and only runs `php -l`.

| Layer | Tooling | Result |
| --- | --- | --- |
| Types, icons, dead CSS | `npm run check` | clean |
| API contract, in-process (shared TypeScript core used by Netlify/dev) | `node scripts/qa/api-contract.mjs` | **129 passed, 0 failed** |
| API contract over HTTP, real Apache + PHP 8.3.36 | `… <base> owner <password>` | **107 passed, 0 failed** |
| Customer purchase, desktop and mobile (Chrome) | `flow-purchase.mjs` | all checks passed |
| Owner adds category/product → customer orders → owner confirms → customer tracks | `flow-owner-store.mjs` | **26 passed** |
| Branding, staff permissions, Instagram import (fake feed), reset | `flow-admin-features.mjs` (dev server) | **28 passed** |
| Every public and admin page: no console error, CSP violation or failed request; mock routes are 404 | `sweep-routes.mjs` | all routes clean |
| SEO: titles, canonical, structured data, sitemap, robots, 404s, server/browser parity, private pages `noindex` | `seo-check.mjs` | **153 passed** configured / **135 passed** unconfigured |
| Photo scanner served by the shop itself under production CSP, no external requests | `vendor-scan-check.mjs` | **6 passed** |
| Passive + active security scan (including the PHP2Shell checks of section 4) | `security-scan.mjs --owner …` | **108 passed, 0 failed** |
| Dependencies | `npm audit --omit=dev` | 0 vulnerabilities |
| Secrets | `git grep` and `git log -G` over the tree and history | none (only test fixtures in `scripts/qa`) |
| PHP code audit | grep for `eval`, `unserialize`, `exec`/`system`/`proc_open`, `extract`, dynamic `include`, `call_user_func` with user input | none; the single `call_user_func` dispatches a fixed route table |
| PHP syntax | `php -l` on every PHP file | clean; 7.3+-only syntax avoided in new code (reviewed, not executed on 7.x) |

The security scan covers: 47 sensitive paths (config, data, backups, `.git`, `.env`, uploads scripts…), CSP/XFO/nosniff/Referrer/Permissions/COOP headers on three page types, CORS and preflight from a foreign origin, CSRF header and `Origin` checks, error leakage, HTTP methods, default credentials, secrets in the shipped JavaScript, hostile paths (script injection, CRLF, foreign `Host`, very long path), TLS and HTTP→HTTPS (when the address is https), login cookie flags and logout invalidation, user enumeration, **stored XSS** through product, category and order fields (raw HTML, JSON-LD, `<noscript>`, `sitemap.xml`, and rendered in the storefront and the admin in Chrome), malicious uploads, and the request-type gate and body limits that narrow what reaches the PHP engine.

## 2. Findings and fixes

Severity: **High** blocks launch, **Medium** fix before launch, **Low** documented.

| ID | Sev. | Finding | Status |
| --- | --- | --- | --- |
| F-01 | High | The CSP hash of the boot script was computed on text with Windows line endings (CRLF) while browsers hash it with LF. On a Windows-built package the boot script was **blocked on every page**. | Fixed: `csp.mjs` normalises line endings before hashing; `package.mjs` writes LF in every text file; `.gitattributes` forces LF. Regression: `sweep-routes.mjs`. |
| F-02 | Medium | About 30 unlinked **design mock-ups** were publicly reachable in production, including a fake «advisor online now» chat with a placeholder Saudi phone number, a returns form that sends nothing, and fake-data admin pages (one outside the login guard). | Fixed: development-only (`src/routes.mockups.tsx`); 404 in production. |
| F-03 | Medium | The server accepted `payment: card` or `zaincash` although only cash on delivery exists, so a crafted request could create an order that looks pre-paid. | Fixed in PHP and the TypeScript core; contract test added. |
| F-04 | Medium | `robots.txt` blocked `/api/`, which Googlebot needs to render pages; no sitemap, no per-page metadata, relative `og:image`, no structured data. | Fixed: server-generated robots/sitemap, per-page metadata (server and app), absolute Open Graph images, JSON-LD, real 404s. |
| F-05 | Medium | On Apache the `X-Robots-Tag: noindex` header for private pages was never sent (the internal rewrite renames the variable with a `REDIRECT_` prefix). Found only on real Apache. | Fixed in `.htaccess`; asserted by `seo-check.mjs`. |
| F-06 | Low | Runtime dependency on jsDelivr and Google Storage for the photo scanner. | Fixed: MediaPipe 0.10.35 and both models are self-hosted (`SHA256SUMS`); CSP has no external script origin. |
| F-07 | Low | Rate limits key on `REMOTE_ADDR`; behind Cloudflare or a CDN every visitor shares one address. | Mitigated: optional `trusted_ip_header`; `?r=health` reports `clientIp`. |
| F-08 | Low | Order e-mails were sent from the request's `Host`. | Fixed: from `no-reply@<site_url host>` when configured. |
| F-09 | Low | HTTPS redirect would loop behind a proxy that terminates TLS. | Fixed: `X-Forwarded-Proto` condition (tested on Apache). |
| F-10 | Info | Under Apache, API responses carry both PHP's and `.htaccess`'s security headers (identical values); mod_php sends two `Set-Cookie` on login (browsers keep the last). | Accepted; QA clients follow browser semantics. |
| F-11 | Low | Coupon codes are part of the public catalog (the cart validates them in the browser). | Accepted; the admin screen now says so. |
| F-12 | Info | `package.json` still described a jewelry house; the repo mixed CRLF and LF. | Fixed. |
| F-13 | **High** | **PHP2Shell** (CVE-2026-109618, CVE-2026-109619): two critical flaws in the PHP engine itself. Not in this code; the fix is the host's PHP update. | **Open until the host runs a fixed PHP.** App now detects an unfixed runtime and warns the owner; see section 4. |
| F-14 | Medium | Every URL accepted any POST body type, so PHP's multipart and urlencoded parsers were reachable by anyone on any path. | Mitigated: Apache rejects urlencoded POSTs everywhere and multipart POSTs everywhere except `/api/index.php?r=upload` carrying a session cookie, before PHP starts. |
| F-15 | Medium | Public routes (login, order, tracking) accepted 4 MB JSON bodies of any nesting. | Fixed: 64 KB cap on those three routes, JSON depth 32 (PHP and TS core; contract tests). |
| F-16 | Low | `?r=health` disclosed the exact PHP version to everyone. | Fixed: version and patch status are visible only to the signed-in owner. |
| F-17 | Low | `session.upload_progress` (on by default) is one of the two PHP2Shell paths and the shop never uses it. | Mitigated: disabled in `.htaccess` for mod_php (verified), and best-effort in `.user.ini`; hosts on PHP-FPM/LiteSpeed set it in `php.ini`. |
| F-18 | Low | `post_max_size` 70M / `upload_max_filesize` 64M were far above the 40 MB video limit. | Lowered to 48M / 42M. |
| F-19 | Medium | **Login rate limits could be exceeded with parallel requests**: the limit was checked first and counted only after the password check, so simultaneous attempts all passed the check. Measured: 40 parallel wrong passwords → 10–14 password checks on PHP (limit 8); 30 of 30 on the TypeScript core. Also on the owner's reset confirmation. | Fixed: every attempt is reserved inside the lock before the password is checked and cleared on success (PHP), plus per-key serialisation in the TypeScript core. Re-test: exactly 8 of 40 on three runs. Contract tests for the per-address and per-account limits under parallel load. |
| F-20 | Medium | **Order tracking disclosed the customer's name, e-mail, full address and delivery notes** to anyone with a phone number and an order number. Order numbers are sequential and there was no per-phone limit, so someone who knows a person's phone could enumerate numbers from rotating addresses and obtain that person's home address. | Fixed: tracking returns status, items and amounts only (all three implementations; the browser keeps the address from the time of ordering); 20 lookups per phone per hour regardless of address. Contract tests. |
| F-21 | Medium | The owner password typed into `config.php` (or the Netlify environment) was not checked against the password rules applied everywhere else: `password123` or a password containing the username was accepted. | Fixed: PHP refuses admin login (503 with instructions) until it passes the rules; the TypeScript core lets the owner in only to change it. Verified on the container with `password123` and a password containing `owner`. |
| F-22 | Low | Internal image paths (`/…`) accepted quotes, spaces and angle brackets. Not exploitable today (React and the server escape them), but one careless template away from attribute injection. | Fixed: same character rules as `https://` links (PHP and TypeScript). Contract test. |
| F-23 | Low | The TypeScript core (Netlify, dev) lacked the `Origin` check PHP performs on state-changing requests. | Fixed: same check. |
| F-24 | Low | Development dependencies had advisories (undici: high, postcss-selector-parser: moderate). Not shipped. | Fixed with `npm audit fix`; `npm audit` reports 0 for all dependencies. |
| F-25 | Info | `security-scan.mjs` crashed against a TLS front that rejects unknown hostnames (Caddy, CloudFront) and assumed HTTP on port 80. | Fixed: forged-Host test keeps the real SNI and counts a refused connection as a pass; `--http-port`; the browser part accepts a private test CA when `NODE_EXTRA_CA_CERTS` is set. |
| F-26 | Info | The dev server's default password `owner12345` would now be rejected by F-21. | Changed to a compliant development default; QA scripts updated. |
| F-27 | — | F-13 (PHP2Shell) on AWS. | **Closed for the AWS deployment**: the image pins PHP 8.4.27 by digest and the build fails on an older engine. Still applies to shared hosting. |
| F-28 | Medium | `/collections/all` («كل المنتجات») and `/collections/offers` («العروض») — linked from the main menu, the home page and every «عرض الكل» button — show products in the app but were served as **HTTP 404 with a «page not found» title and `noindex`** by both the server and the browser metadata. | Fixed: one definition in `seoPages.json` used by `seo.php`, `seo.ts` and both collection pages; 200 with real titles, listed in the sitemap; «العروض» stays `noindex` and out of the sitemap while no product has a sale price. `seo-check` covers both (failed 10 checks before the fix). |
| F-29 | Medium | On Apache (shared hosting) the JavaScript bundles were sent **uncompressed** (~320 KB main bundle): Apache serves `.js` as `text/javascript`, which the `.htaccess` compression list did not include. | Fixed in `server/hosting/.htaccess`; `seo-check` asserts compressed JS and CSS. (AWS was unaffected: Caddy compresses.) |
| F-30 | Medium | A staging stack on AWS would have been **indexable as production** (the domain was always written into `site_url`). | Fixed: CloudFormation `Stage` parameter; `staging` leaves `site_url` empty, so every page is `noindex` and robots.txt disallows all. The container suite checks both modes. |
| F-31 | Low | AWS had no HTTP-level health alarm: a crashed container, an expired certificate or a full disk while the instance stays up went unnoticed. | Fixed: `host/healthcheck.sh` every 5 minutes over HTTPS on the server itself → `SiteHealthy` metric → `SiteDownAlarm` (e-mail on failure and recovery). |
| F-32 | Low | Six mobile pages (search, checkout, order tracking, account, FAQ, categories) had no `<h1>`. | Fixed with the same visual title rendered as `h1` (search: a screen-reader heading). |
| F-33 | Medium | No CI, no required checks, no Dependabot, no automated secret scanning or dependency audit on pull requests. | Added `.github/workflows/ci.yml` (actions pinned by commit SHA; gitleaks; `npm audit --audit-level=high`; types; unit, contract and browser suites; the full AWS container suite) and `.github/dependabot.yml`. Repository settings (branch protection, Dependabot alerts) are the owner's to switch on (section 7). |
| F-34 | Info | gitleaks over every branch: 16 hits, all test-fixture passwords and a cron token in `tests/` of the unmerged `claude/nifty-turing-csz4ep` branch (a separate Next.js prototype). None in the shop's history. | Not merged anywhere. The repository is public: delete that branch if unused, or confirm those values were never used outside tests. |
| F-35 | Info | `README.md` was stored as UTF-16, so git treated it as binary (no diffs, no review). | Converted to UTF-8 and extended (install, environment variables, data layout, troubleshooting). |

## 3. Residual risks (accepted, with mitigation)

| ID | Risk | Mitigation |
| --- | --- | --- |
| R-01 | Hidden (draft) products and categories are visible through `GET catalog`. Filtering them server-side would delete drafts if an owner saved a catalog loaded before login. | Documented; do not store secrets in drafts. Follow-up: reload the catalog after login, then filter. |
| R-02 | Admin login is password-only. | 8 failed attempts per address and 20 per account lock for 15 minutes; common passwords rejected; owner e-mail and host account need 2FA. |
| R-03 | Shared mobile networks can put many customers behind one address; the limit is 12 orders per hour per address and 3 open orders per phone. | Adequate for this shop. |
| R-04 | Orders and phone numbers are plain files (`api/data/orders.php`), protected by `.htaccess`, a PHP guard line and `Require all denied`. | Strong host-account password + 2FA; private backups. |
| R-05 | `mail()` deliverability depends on the host. | Orders are always in the admin list. |
| R-06 | `style-src 'unsafe-inline'` (React inline styles). | Scripts are locked (no `unsafe-inline`/`unsafe-eval`; boot script by hash). |
| R-07 | Runtime-tested on Apache 2.4 with PHP 8.3.36, and the API contract on the PHP 8.4.27 and 8.5.12 built-in server (§8). Not executed on PHP 7.x or LiteSpeed (R-20). | PHP ≥ 8.2.35 / 8.3.36 / 8.4.27 / 8.5.12; run the live-safe scripts on the real host. |
| R-08 | TLS checks run only against an https address. | Run `security-scan.mjs https://<domain>` once SSL is on. |
| R-09 | Development-only npm advisories exist (not shipped). | Not in the deployed package. |
| R-10 | The request-type gate is defence in depth, not authentication: a client can fake a session cookie string to pass it. | The vulnerable code is the engine; only an updated PHP removes the risk. |
| R-11 | Account lock-out as denial of service: anyone who knows the owner's login name can trigger the 15-minute account lock with 20 wrong passwords. | Use a non-default name (`AdminUsername` on AWS, `admin_username` in `config.php`); the login-attack alarm e-mails the owner on AWS. |
| R-12 | AWS runs on one instance in one availability zone: hardware failure is recovered automatically, but a zone outage means downtime, and orders placed after the last daily backup depend on the EBS volume itself. | EBS durability, daily snapshots and S3 archive; restore steps in `AWS-DEPLOYMENT.md` §7. Fargate/EFS or multi-AZ is the upgrade path. |
| R-13 | No WAF or CDN in front of AWS by default; flooding is limited only by the app's rate limits and the instance size (CPU credits `standard`, so a flood slows the site rather than raising the bill). | CloudFront + AWS WAF documented as an option (`AWS-DEPLOYMENT.md` §9). |
| R-14 | Order e-mails (`mail()`) do not work inside the AWS container (no mail server). | Orders always appear in the admin panel; SES relay documented as a follow-up. |
| R-15 | Pinned images (PHP, Caddy, Compose) need a person to refresh them when advisories appear; the OS updates itself. | Monthly check listed in `AWS-DEPLOYMENT.md` §8; the admin PHP notice and `security-scan --owner` still flag an unfixed PHP. |
| R-16 | On Netlify, parallel function instances keep separate counters, so rate limits there are approximate (F-19 is fully fixed on PHP and within one Node process). | Netlify is a preview only. |
| R-17 | `main` has no branch protection and no required review; Dependabot alerts are off. Every change so far was written and verified by one author (Claude), with no independent second review of the auth, infrastructure and CI changes. | Owner: protect `main` (require the CI checks and one review), enable Dependabot alerts and security updates (section 7). |
| R-18 | Customer accounts do not exist on the server (by design): «حسابي» shows only what is stored on that device; customers track orders by number + phone. There is no online payment or courier integration (cash on delivery). | Documented in the README; not a defect. |
| R-19 | «العروض» is in the main menu but is empty until the owner sets an old price on a product (it says so and is not indexed). | Owner decision: add discounts or remove the menu item. |

## 4. PHP2Shell — CVE-2026-109618 and CVE-2026-109619

### What was reported
You asked about two PHP vulnerabilities found with "GPT Sol". Checked against the sources below: the report is real.

- PHP's own advisory (php.net, 21 Oct 2026): two **critical (CVSS v4.0 9.2)** flaws that "can allow unauthenticated remote code execution" in **PHP itself**, affecting PHP-FPM, Apache mod_php, php-cgi, FrankenPHP and LiteSpeed; **mod_php is the worst case** (an exploit can run before any application code). Fixed in **8.5.12, 8.4.27, 8.3.36, 8.2.35** (and 8.6.0 RC4). PHP 8.1 and older no longer get upstream updates (minimal source backports exist for 7.4, 8.0 and 8.1; distributions backport on their own).
  - CVE-2026-109618 ([GHSA-w8hw-w9fx-j79w](https://github.com/php/php-src/security/advisories/GHSA-w8hw-w9fx-j79w)): out-of-memory handling can interrupt PHP while request data is only partly initialised, and request cleanup then trusts it.
  - CVE-2026-109619 ([GHSA-6wmf-4rv5-p3rp](https://github.com/php/php-src/security/advisories/GHSA-6wmf-4rv5-p3rp)): request-owned state survives after its memory is freed and a later request on the same worker uses it. Confirmed paths: the session upload-progress feature (mod_php and PHP-FPM) and, on PHP 8.5, fatal-error backtraces.
- Qualys, Patchstack and press coverage (Tom's Hardware, Fortune) attribute the discovery to teams using AI (Calif with OpenAI's GPT-5.6 Sol; Wiz with several tools).
- **Exploitation:** Cloudflare says it saw early attack traffic and shipped default WAF rules (stopgap, free plans included). Reports of *successful* compromises of Cloudflare-proxied sites are **not confirmed** in the sources I could read, and sources disagree on whether exploitation in the wild has been shown. Treat it as urgent either way.

Sources: [php.net advisory](https://www.php.net/), [php.net ChangeLog 8.x](https://www.php.net/ChangeLog-8.php), [Qualys](https://blog.qualys.com/vulnerabilities-threat-research/2026/10/20/php-announces-critical-security-release-for-two-vulnerabilities), [Patchstack](https://patchstack.com/articles/php-major-vulnerability-alert-10-2026/), [Cybersecurity News on Cloudflare](https://cybersecuritynews.com/php-early-exploitation-attempts/), [Tom's Hardware](https://www.tomshardware.com/tech-industry/cyber-security/openai-says-gpt-5-6-sol-helped-uncover-critical-php-flaws-that-could-affect-70-percent-of-websites-ai-assisted-researchers-turned-two-year-old-bug-that-stumped-human-developers-into-working-exploits-in-two-weeks).

### Is it in this codebase?
**No: the flaws are in the PHP engine, so no line of the shop's PHP or JavaScript contains them, and no edit to the shop can remove them.** Any PHP site is exposed while its host runs an unfixed PHP, this one included. PHP's advisory says updating is the only complete solution. The Netlify preview and the dev server run Node, not PHP, and are not affected.

The code audit found nothing that makes it worse: no `eval`, `unserialize`, shell execution, dynamic `include` or user-controlled file paths; the one `call_user_func` dispatches a fixed route table.

### What the code does about it
1. **Detects an unfixed runtime.** `iris_php_fix_status()` (`server/api/lib.php`) compares the running PHP with the fixed releases. The signed-in **owner** sees a red notice on the admin home page (with a ready-to-paste message for hosting support); `security-scan.mjs --owner` fails the same way. It is an estimate: some hosts patch without changing the version number, so the notice asks for a written confirmation.
2. **Narrows what reaches the PHP parser** (`server/hosting/.htaccess`): Apache refuses urlencoded POSTs everywhere, and multipart POSTs everywhere except `/api/index.php?r=upload` with a session cookie, before PHP starts (the shop only sends JSON and uploads files through that route). Verified on real Apache by the security scan. This shrinks exposure to one route; it does not fix the engine.
3. **Public routes accept only small bodies**: 64 KB for login, orders and tracking, JSON depth 32, in PHP and the TypeScript core.
4. **Disables session upload progress** for mod_php through `.htaccess` (verified: PHP's default is on; the shipped file turns it off) and best-effort through `.user.ini`.
5. **Stops advertising the PHP version**: `?r=health` no longer returns it.
6. Lowered `post_max_size` / `upload_max_filesize` to 48M / 42M (the real 40 MB video limit plus overhead).
7. Docs and host checklist now require a fixed PHP before launch.

### What must still happen (the real fix)
**The host must run a fixed PHP.** Check in the host panel and ask in writing. Ready message for the support ticket:

> Hello, please confirm that the PHP version serving my hosting account is 8.2.35, 8.3.36, 8.4.27, 8.5.12 or newer, or a vendor build that includes the fix for CVE-2026-109618 and CVE-2026-109619 ("PHP2Shell"), and restart the PHP workers. Please also tell me which PHP handler my account uses (mod_php, PHP-FPM, LiteSpeed). Please reply in writing. Thank you.

If the host cannot update: choose another host (do not launch on PHP 8.1 or older unless the provider confirms a backport). Host-level settings that PHP lists as partial mitigations (the host or server admin applies them; the shop does not set them because they trade availability for safety and `.user.ini` is not a reliable place): `session.upload_progress.enabled=0` in `php.ini` or the pool; on PHP 8.5 `fatal_error_backtraces=0`; lower `post_max_size` (8M without uploads, 32M with) and web-server limits on multipart parts and field counts; per-worker memory limits through cgroups, never `RLIMIT_AS`/`RLIMIT_DATA`. These "do not make an installation safe".

If the site is behind Cloudflare: its WAF rules are a stopgap that only helps when the origin accepts traffic from Cloudflare alone, and a block does not prove nothing reached the origin. Keep the origin patched; set the WAF to *block*, not *log*; set `trusted_ip_header` (runbook §8).

Signs of attack to look for (Patchstack): unusual multipart requests followed by memory-limit errors or repeated HTTP 500, oversized or malformed session cookies, unexplained PHP worker restarts. After a suspected compromise: update, rotate the owner and staff passwords and the Instagram token, and restore from a clean backup.

### Verification
- Owner signs in: no red notice on the admin home page.
- `node scripts/qa/security-scan.mjs https://<domain> --owner owner:<password>` on **staging** passes the section titled "PHP2Shell" (request-type gate, body limits, no version disclosure) and the "PHP … fix" check after login.
- The hosting panel shows a fixed PHP version.

### Local tooling note
The portable PHP 8.5.11 used earlier on the developer machine is a vulnerable build. It served only `127.0.0.1` for tests and is now stopped; replace it with 8.5.12 or delete it. The Docker image used for the final tests (`php:8.3-apache`) is 8.3.36.

## 5. Re-running

See [`DEPLOYMENT-RUNBOOK.md`](DEPLOYMENT-RUNBOOK.md) §2 for which scripts are safe on the live shop. The staging-only active scan:

```bash
node scripts/qa/security-scan.mjs https://staging.example --owner owner:PASSWORD
```

## 6. Penetration test and AWS pre-launch audit (2026-10-30)

### Target
The AWS deployment exactly as it ships ([`AWS-DEPLOYMENT.md`](AWS-DEPLOYMENT.md)): the `npm run package:aws` bundle built into the `deploy/aws` image (Apache 2.4.69, **PHP 8.4.27**, read-only, non-root) behind **Caddy 2.11.7** with TLS, run locally with Docker Compose. Caddy used its internal test CA instead of Let's Encrypt; everything else matched production. Browser flows that cannot use a private CA ran against the same container over a local HTTP port. The CloudFormation template was linted, not deployed (no AWS account was used).

### Method
1. Code review of every server route in all three implementations (PHP, TypeScript core, browser demo): authentication, sessions, authorisation per staff section, catalogue merge, orders and stock, tracking, uploads, Instagram (SSRF), reset, SEO HTML output, CSP and front-end sinks (`innerHTML`, `url(...)`, `window.open`).
2. Existing automated suites against the container, then targeted attacks (scratch script, not shipped): parallel login race, tracking enumeration and data exposure, path traversal and encoding tricks (`..`, `%2e%2e`, `%2f`, `%00`, case, `.well-known/..`), session fixation and tampered cookies, cross-site `text/plain` POST, CL+TE request smuggling, oversized headers, `TRACE`, TLS 1.0/1.1 downgrade, forged `Host`, container escape surface (filesystem writes, capabilities, metadata endpoint).
3. Fixes (F-19 to F-24), then the full suite again on a rebuilt image.
4. Pre-launch audit: dependency audit, secret scan of the tree and the whole git history, ShellCheck, cfn-lint, all end-to-end flows.

### Results after the fixes

| Check | Result |
| --- | --- |
| API contract, in-process (TypeScript core) | **137 passed, 0 failed** (8 new checks) |
| API contract over HTTPS against the AWS container | **111 passed, 0 failed** |
| `security-scan.mjs --owner` over HTTPS | **115 passed, 1 failed**: the certificate-lifetime check, because Caddy's local test CA issues 12-hour certificates. Let's Encrypt certificates last 90 days; re-run on the real domain. |
| Parallel login race (40 requests) | 8 password checks, 32 refused, on three runs (before: 10–14) |
| Tracking | no name, e-mail or address in the response; the 21st lookup for one phone within an hour is refused |
| Weak first password (`password123`, password containing the username) | admin login refused (503) |
| Traversal and encoding tricks (15 paths) | all 403/404, nothing leaked; `/server-status` and `/server-info` are the shop page (modules disabled) |
| Session fixation / tampered cookie / cross-site POST | new ID issued on login / rejected / 403 |
| CL+TE smuggling, 40 KB header, `TRACE` | single response / 431 / 405 |
| TLS | 1.0 and 1.1 refused; 1.2 and 1.3 with AEAD ciphers; HTTP → HTTPS 308; HSTS one year |
| Container | `www-data`, 0 capabilities, read-only root (writes fail outside `api/data`, `uploads`, `/tmp`), `no-new-privileges` |
| Purchase flow (desktop + mobile) | all checks passed |
| Owner flow | **26 passed** |
| Route sweep (all public and admin pages, CSP violations, console errors) | all routes clean |
| SEO | **153 passed** |
| Photo-scanner vendor files | **6 passed** |
| Admin features (dev server: branding, staff permissions, Instagram import, reset) | **28 passed** |
| `npm audit` (all dependencies) | 0 vulnerabilities |
| Secrets, tree and history | none (only documented demo/test values) |
| cfn-lint 1.59.0 on the template · ShellCheck 0.11.0 on every shell script, including the boot script rendered from the template | clean |

### Not covered
Nothing ran on a real AWS account: stack creation, Let's Encrypt issuance, the awslogs driver, DLM snapshots, alarms and `iris-deploy` over SSM are untested end to end. Run the launch checks in [`AWS-DEPLOYMENT.md`](AWS-DEPLOYMENT.md) §6 on a staging stack first. No load test was run.

## 7. Release audit and pull-request integration (2026-10-30, second pass)

Scope: everything in sections 1–6 again on the final tree, plus functional, accessibility, SEO and performance review, CI, and the merge of PRs #2 and #3. Findings F-28 to F-35 and risks R-17 to R-19 above come from this pass.

### What was verified (final tree, all executed)

| Area | Command | Result |
| --- | --- | --- |
| Dependencies | `npm ci` (lockfile) · `npm audit --audit-level=high` | installed from the lockfile · 0 vulnerabilities |
| Types, icon font, dead CSS | `npm run check` | clean |
| Unit tests (passwords, permissions, phone numbers, tracking redaction, image URLs, parallel rate limit, upload sniffing, CSP hash) | `node --test scripts/qa/unit.test.mjs` | **8 passed**; the rate-limit test fails (30 of 30 allowed) when the lock is removed |
| API contract, TypeScript core | `node scripts/qa/api-contract.mjs` | **137 passed** |
| AWS bundle, containers and every HTTP/browser suite | `npm run package:aws && node scripts/qa/aws-stack.mjs` | PHP lint all files · contract over HTTPS **111** · security scan **115** (`--local-ca`) · purchase flow (desktop + mobile) all · owner flow **26** · route sweep all clean · SEO production **175** · photo scanner **6** · SEO staging (never indexable) **155** — 0 failures |
| Admin features (staff permissions, branding, Instagram import with the fake feed, reset) | `flow-admin-features.mjs` on the dev server | **28 passed**, 4 consecutive runs after removing a timing race in the test's wait (the assertion is unchanged) |
| Accessibility heuristics, console and network errors, mobile overflow, broken internal links (one-off script, 18 desktop + 19 mobile pages) | Playwright | 0 issues; 24 internal links, 0 broken (2 broken before F-28); one external link (Instagram) |
| Page weight, mobile, no throttling, home / product | Playwright | LCP ≈ 0.8 s; 610 / 803 KB transferred, JavaScript 141 / 152 KB (448 KB before F-29) |
| Template, scripts, workflow | cfn-lint 1.59.0 · ShellCheck 0.11.0 (incl. the boot script rendered from the template) · actionlint 1.7.7 | clean |
| Boot script OS steps on the real Amazon Linux 2023 image | `amazonlinux:2023` container | `releasever=latest` upgrade, packages `docker dnf-automatic dnf-plugins-core xfsprogs`, `automatic.conf` edits, `dnf needs-restarting` — all work; rollback picks the previous release and refuses on the oldest |
| Secrets | gitleaks 8.30.1 (`--redact`) over the full history of every branch and over all changed files | shop history and changes clean; see F-34 for the unmerged prototype branch |

Not verified: anything on a real AWS account (stack creation, certificates from Let's Encrypt, CloudWatch shipping, snapshots, alarms, SSM deploy), real-network performance from Iraq, and load. Customer accounts, online payment and courier integrations do not exist (R-18).

### Owner actions on GitHub and AWS (not done for you)
1. **Protect `main`**: Settings → Branches → add a rule for `main` requiring the CI checks `Checks, unit and contract tests, build` and `AWS container (Caddy + Apache/PHP) end to end`, and one approving review.
2. **Enable Dependabot alerts and security updates**: Settings → Code security. `.github/dependabot.yml` adds weekly version updates once merged.
3. **Delete or review `claude/nifty-turing-csz4ep`** (F-34) and the other stale `claude/*` branches if no longer needed.
4. **AWS**: everything in [`AWS-DEPLOYMENT.md`](AWS-DEPLOYMENT.md) §2–§6, starting with a `Stage=staging` stack. No AWS resource was created during this work.

## 8. Final cPanel / PHP 8.3+ hardening pass (2026-11-06)

Scope: the production package for Namecheap shared hosting (cPanel), re-audited end to end on the final tree. The AWS deployment was not changed (two small PHP changes in `server/api` are shared with its container: see F-36 and F-39).

### Findings and fixes

| ID | Sev. | Finding | Status |
| --- | --- | --- | --- |
| F-36 | Medium | **Updating overwrote the owner's settings.** The only package carried `api/config.php`, and File Manager's Extract has no «skip existing». Extracting a new package over a live shop reset `site_url` (indexing silently off), `notify_email`, `trusted_ip_header` (rate limits seeing one address behind Cloudflare) and the first-login password. The old instruction «skip these three files» cannot be followed in File Manager. | Fixed: `npm run package` now also writes `release/iris-store-update.zip` = the same site **without** `api/config.php`. `api/data/` and `uploads/` carry no data files in either zip. Tested: update zip extracted over a live copy (10 orders, changed owner password, staff account, uploaded image, changed settings) → 27 data/config files **byte-identical** (SHA-256), every function still works. A missing `config.php` no longer crashes the site: safe defaults (no password, no indexing) and `?r=health` shows `"config":false`. |
| F-37 | Medium | **Package permissions and paths.** The Windows `tar` wrote entries as `./path` with mode 666. Some cPanel extractors honour stored modes, and a world-writable `.php` file or folder is rejected with a 500 by suPHP/LiteSpeed strict mode. | Fixed: own dependency-free ZIP writer (`scripts/deploy/zip.mjs`): relative paths, UTF-8 names, files 644, folders 755, on any OS. Verified by an independent reader (Python `zipfile.testzip`) and by extraction with `unzip` in a Linux container. |
| F-38 | Medium | **PHP selection lost on install/update.** cPanel normally stores the chosen PHP version as lines in `public_html/.htaccess`; extracting a package replaces that file, silently returning the site to the account's default PHP (possibly unpatched or old). The earlier instruction chose PHP *before* extracting. | Fixed in the procedure (select PHP **after** extracting, and after every update) and in the product: the admin home now shows the running PHP version to the owner (a grey line when patched; the red PHP2Shell notice when not), so a regression is visible at once. |
| F-39 | Low | `curl_close()` is deprecated in PHP 8.5 (no effect since 8.0). | Fixed: only called below PHP 8.0. Contract run on 8.5.12: no warnings or deprecations in the log. |
| F-40 | Low | «api/data not writable» told the owner only «755»; on hosts where PHP runs as another user that is not enough. | Message and docs now say «try 775 if it persists» (tested: root-owned files with PHP as www-data → clear message; 775/777 fixes it). |
| F-41 | Info | **The package could not prove it was clean.** | New `scripts/deploy/verify-package.mjs`, run by every `npm run package` (and `npm run package:verify`): fails on runtime data (orders, sessions, uploads, backups), `.env`/`.git`/source maps/logs, a password other than `CHANGE-ME` or a non-empty `notify_email` in `config.php`, keys and tokens (AWS, GitHub, Slack, Instagram, private keys, the dev/test passwords), CRLF in PHP/`.htaccess`, a CSP that does not match the boot-script hash in `index.html`, unsafe zip paths or modes, a zip that differs from the folder, or an update zip that contains `config.php`. Unit-tested with a deliberately dirty package. |

### Verified (executed on the final package, extracted from the zip into a fresh Linux volume, PHP as a non-root user)

| Area | Result |
| --- | --- |
| PHP syntax | `php -l` on every `server/api` file under 8.3.36, 8.4.27 and 8.5.12: clean |
| API contract over HTTP | **111 passed** on Apache 2.4.69 + mod_php 8.3.36, **111** on the PHP 8.4.27 server and **111** on 8.5.12; no Warning/Deprecated/Notice lines in any PHP log |
| Security scan, passive / with owner (uploads, cookies, stored XSS) | **71 / 108 passed**, 0 failed |
| Customer purchase flow (desktop + mobile), owner flow, photo scanner, SEO check, route sweep (87 routes, 42 admin) | all passed; sweep «all routes clean» |
| Direct file access | `api/config.php`, `lib.php`, `inc/*`, `api/data/*`, `.lock`, backups, `seo-pages.json`, `.user.ini`, `.htaccess`, `uploads/.htaccess`: **403/404** with `.htaccess` active **and with `.htaccess` ignored** (`AllowOverride None`): `config.php`, `lib.php` and `inc/*` answer 403 from the `IRIS_API` guard, data files 404 from the PHP guard line, bodies empty |
| Uploads | content sniffing (no SVG/HTML/PHP), random names, `uploads/.htaccess` denies scripts, `nosniff`, sandbox CSP; a PHP file posted without a session cookie is refused before PHP |
| Domain build (`IRIS_SITE_URL=https://…`) | `http://` → 301 to `https://` keeping path and query; `www`/other host → 301 to the canonical address; canonical and `og:url` correct; `robots.txt` has `Sitemap:`; admin, cart and API answer `noindex`; urlencoded POST refused |
| Backup and restore | archive of `api/data` + `uploads` + `config.php` restored onto a brand-new install: orders (tracking by number + phone), settings, products, staff, the **changed** owner password and the uploaded image all back; catalog restored by copying a `backups/catalog-….php` file over `catalog.php`; owner password recovery by deleting `auth.php` |
| Permissions | extracted as the PHP user: no group/world-writable file or folder; extracted as another user: clear «not writable» message, fixed by 775/777 |

### Residual risks added by this pass

| ID | Risk | Mitigation |
| --- | --- | --- |
| R-20 | **Not run on a real Namecheap account**: LiteSpeed Enterprise, CloudLinux CageFS and the host's web firewall were not available. Every directive in `.htaccess` is standard Apache syntax (optional ones inside `IfModule`), but only the first launch proves the stack. | Run the live-safe scripts (runbook §2) against the staging address first; if a firewall rule blocks uploads, ask support to whitelist that rule for the domain. |
| R-21 | The package contains the text `demo1234` in JavaScript chunks: the list of refused passwords, and the browser-only demo (`demoApi`), which is not reachable in a PHP build (`VITE_DEMO` unset). It is not a credential of the shop. | None needed; `verify-package` deliberately does not treat it as a secret. |
| R-22 | Backups are manual (monthly download) unless the plan includes host backups; backups contain customers' phone numbers and the Instagram token. Orders placed after the last backup are lost if the account is lost. | Runbook Q5; keep downloads private; enable the host's backups too. |
| R-23 | PHP errors go to the host's default `error_log` (inside `api/`, where `.htaccess` denies it). | Denied by `api/.htaccess`; checked: `/api/error_log` answers 403. |
