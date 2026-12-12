# Migration report

**From:** React 19 + Vite single-page app, a PHP 8 API and JSON file storage, packaged for cPanel and AWS.
**To:** Next.js, NestJS, PostgreSQL/Prisma, Docker Compose. One architecture; nothing of the old one remains in the deliverable.

Audit of what existed, and where each feature went: [migration/FEATURE-INVENTORY.md](migration/FEATURE-INVENTORY.md).
Starting point: commit `46e2e8e`, kept unchanged as the local branch `backup/pre-migration-2026-12-11`. Git history was not rewritten.

## Removed

`src/`, `server/` (PHP), `public/` (the files still used moved to `apps/web/public`), `design/`, `netlify/`, `netlify.toml`, `deploy/`, `index.html`, Vite, Tailwind 3 and PostCSS configuration, `package-lock.json`, `.env.demo`, `.env.netlify`, `scripts/{deploy,fonts,stitch}` and the old QA scripts, and the cPanel, AWS, Netlify, hand-over, prompt and security documents of the old architecture.

About 230 pictures that only the unshipped design mock-up screens used were not carried over. Every picture, font and script the new application references is present in `apps/web/public`.

## Deliberate differences

| Difference | Why |
| --- | --- |
| The owner account is created with a one-time setup code; there is no default password and no "change the default password" step | No default production passwords |
| Passwords are hashed with Argon2id; sessions are stored in the database | Security requirement |
| Imported staff accounts are **paused and have no usable password** | The owner re-enables each one and sets a new password, rather than trusting old hashes |
| The PHP version warning, the seed-content notice and the browser-only demo mode are gone | They belonged to the old runtime |
| A new shop starts with delivery 5,000 IQD and free delivery from 50,000 IQD | Same values the old installation shipped with; change them in Settings |
| Missing pages answer a real HTTP 404, and product pages are rendered on the server | Better for search engines |
| The category page also lists all product links for readers without JavaScript | Search engines see products beyond the first page |
| The brand mark is rendered at the size the old page actually showed | Visual match |
| Unsupported HTTP methods are refused by the proxy | Hardening |

Not added, because the old store did not have it: online card or Zain Cash payment (shown as unavailable, as before), automatic WhatsApp messages, customer accounts, object storage.

## Moving the live data

The import reads the old store's files: `catalog`, `orders`, `users`, `instagram` (PHP-guarded or plain JSON) and the uploads folder. It backs up the originals, writes everything in one transaction, verifies counts, totals, staff and file checksums, and records the run so that running it again changes nothing.

1. In the old hosting panel, download the folders `api/data` and `uploads`. Put the old store out of use (or stop taking orders) from this moment, so no order is left behind.
2. Deploy the new store ([DEPLOYMENT-GUIDE.md](DEPLOYMENT-GUIDE.md)) and create the owner account, but do not add products yet.
3. On the server, in the repository folder, copy them to `backups/legacy/data` and `backups/legacy/uploads` (`backups/` is ignored by Git and by the image build), then:

```bash
sudo chown -R 1000:1000 backups/migration backups/legacy
docker compose --profile tools run --rm -v "$PWD/backups/legacy/data:/legacy/data:ro" -v "$PWD/backups/legacy/uploads:/legacy/uploads:ro" import-legacy --dry-run
```

4. Read the report. Then run the same command without `--dry-run`, and once more with `--verify-only`.
5. Check the catalog, a few orders and pictures in the admin panel. Re-enable staff and reconnect Instagram if needed.
6. Keep `backups/migration/` (the untouched originals and the report) somewhere private, then delete `backups/legacy/`. Both contain customer data.

Orders keep their numbers, and new orders continue after the highest old number. Stock is taken as it stands in the old files (it was already reduced by the old orders).

If the old store runs on a developer's machine rather than a server, the same script runs locally: `pnpm build`, then `pnpm migrate:legacy --source <data> --uploads <uploads> --dry-run` with `DATABASE_URL`, `APP_SECRET` and `UPLOAD_DIR` set.

**State of the real data:** no production data was available to this migration. The import was tested with generated data in the old format (8 tests), not with the live store's files. Do the dry run and read its report before relying on it.

## Open items

- Container images have not been built or started (no Docker daemon was available); CI's `containers` job or the first server build does that.
- Real SMTP delivery, the real Instagram API and HTTPS certificates need real accounts and a domain.
- Automated deployment to a server is not set up, because there is no server yet.
