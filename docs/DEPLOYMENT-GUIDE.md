# Deployment guide

One Linux server running Docker Compose: PostgreSQL, API, web, Caddy (automatic HTTPS) and a backup service.

> **Status:** the Compose file is validated and the production layout (production-only dependencies, standalone web server, migrations, seed) was exercised without containers. **The container images have not been built or run yet**; the `containers` job in CI is the first place that does. Run it, or a trial on the server, before pointing the domain at it.

## 1. Choose the hosting

PHP shared hosting cannot run this application: it needs long-running Node.js processes, PostgreSQL and preferably Docker. Some shared plans (Namecheap included) run small Node.js apps through cPanel, but not Docker, and their PostgreSQL version may be old; that route is not supported here.

Use a virtual server (VPS) from any provider, or a managed container platform with managed PostgreSQL. This guide describes the VPS:

| | Minimum | Comfortable |
| --- | --- | --- |
| CPU / RAM | 2 vCPU, 2 GB plus 2 GB swap (builds need memory) | 2 vCPU, 4 GB |
| Disk | 30 GB SSD | 60 GB |
| System | Ubuntu 24.04 or 26.04 LTS, x86-64 or ARM64 | |

Choose a region near the customers. Prices change; compare current ones.

## 2. Prepare the server

1. Create a non-root user with `sudo`, sign in with SSH keys, turn password sign-in off.
2. Install Docker Engine and the Compose plugin from Docker's repository, following <https://docs.docker.com/engine/install/ubuntu/>. Add your user to the `docker` group (that group is equivalent to root).
3. Open only ports 22, 80, 443 (TCP) and 443 (UDP) in the provider's firewall. Docker publishes ports around `ufw`, so use the provider's firewall.
4. Turn on automatic security updates (`unattended-upgrades`).

## 3. Get the code

```bash
git clone <your repository URL> iris && cd iris
mkdir -p backups/migration
```

(Create `backups` before the first start so that it belongs to you, not to root.)

## 4. Configure

```bash
cp .env.example .env
chmod 600 .env
openssl rand -hex 32   # POSTGRES_PASSWORD
openssl rand -hex 32   # APP_SECRET
```

Set `POSTGRES_PASSWORD`, `APP_SECRET`, `SITE_ADDRESS=shop.example.com` and `SITE_URL=https://shop.example.com`. All settings: [ENVIRONMENT-VARIABLES.md](ENVIRONMENT-VARIABLES.md).

## 5. Domain and SSL

Create an `A` record (and `AAAA` for IPv6) for the domain pointing at the server. Caddy obtains and renews the certificate itself once ports 80 and 443 reach it; there is nothing to buy or install. For `www`, add the record and a second Caddy site that redirects to the main name.

## 6. Start

```bash
docker compose up -d --build
docker compose ps
```

The order is automatic: PostgreSQL becomes healthy, `migrate` applies the migrations and seeds an empty database, then API, web and Caddy start. Both Dockerfiles build on the server; the first build takes several minutes.

## 7. Owner account

```bash
docker compose logs api | grep -i "setup code"
```

Open `https://shop.example.com/admin/login`, enter the code (or your `OWNER_SETUP_CODE`) and choose the username and password. Do this immediately after the first start. Alternatively set `ADMIN_USERNAME`, `ADMIN_PHONE` and a temporary `ADMIN_INITIAL_PASSWORD` in `.env`: the owner is created on first start and must choose a new password (min 10 characters) at first sign-in.

Sign-in uses the phone number (Iraqi format, stored as +964…) or the username. **Forgot password:** on `/admin/login` the owner enters the registered phone and receives a 6-digit code by SMS (valid 10 minutes, 5 tries, 60 s between codes). This needs `SMS_PROVIDER` (`twilio` or a local gateway through `http`) with `SMS_API_KEY` and `SMS_SENDER` in `.env`; see [ENVIRONMENT-VARIABLES.md](ENVIRONMENT-VARIABLES.md). Without a real provider no code is delivered. If the phone itself is lost or SMS is down:

```bash
docker compose exec api node apps/api/dist/cli/reset-owner.js
```

## 8. Data from the previous store

Only when moving from the old store; see [MIGRATION-REPORT.md](MIGRATION-REPORT.md#moving-the-live-data).

## 9. Backups

The `backup` service writes to `./backups` one minute after it starts and then nightly: a `pg_dump` (custom format) and an archive of the uploads, kept `BACKUP_KEEP_DAYS` days.

```bash
docker compose logs backup
ls -lh backups
```

A backup on the same server does not survive losing the server. Copy the folder elsewhere every night (`rsync`, `rclone` to object storage, or the provider's snapshots) and keep `.env` in your password manager. Test a restore on another machine once, then occasionally:

```bash
sh infrastructure/scripts/restore.sh backups/iris-db-<stamp>.dump backups/iris-uploads-<stamp>.tar.gz
```

## 10. Persistent data

| Volume or folder | Holds |
| --- | --- |
| `pgdata` | Database |
| `uploads` | Pictures, videos, fonts |
| `caddy_data` | Certificates |
| `./backups` | Backups |

`docker compose down` keeps them. **`docker compose down -v` deletes the database and uploads.**

## 11. Health and logs

- `https://shop.example.com/api/v1/health/ready` answers `{"ok":true,"status":"ready"}`. Point an external uptime monitor at it.
- `docker compose ps` shows container health; `docker compose logs -f api` follows JSON logs (rotated, 5 × 10 MB).
- Watch disk space: `df -h`, `docker system df`; `docker image prune` removes old images.

## 12. Updates

```bash
git pull --ff-only
sh infrastructure/scripts/deploy.sh
```

The script dumps the database, keeps the current images as `previous`, builds, applies migrations, restarts and waits for the health checks. If they fail it starts the previous images again. Expect a few seconds of interruption.

## 13. Rollback

```bash
sh infrastructure/scripts/rollback.sh
```

Restores the previous images, **not** the database. If the release changed the schema, restore the `backups/pre-deploy-*.dump` made by the deploy with `restore.sh`, after checking out the previous commit. Orders placed since that dump are lost, so roll back quickly or fix forward.

## 14. Deployment package

The deliverable is the Git repository itself. To hand over an archive without history, local data or secrets:

```bash
git archive --format=zip --output=iris-store.zip HEAD
```

## Automated deployment

CI (`.github/workflows/ci.yml`) tests every push and builds and smoke-tests the containers. It does not deploy: that needs your server address and an SSH key in GitHub secrets, and is worth adding once the server exists.

## Without Docker

Possible on any host with Node.js 24.11+ and PostgreSQL 16+: `pnpm install`, `pnpm build`, `pnpm db:migrate`, `node apps/api/dist/cli/seed.js`, then run `node apps/api/dist/main.js` and the Next.js standalone server under a process manager, behind a reverse proxy that follows `infrastructure/docker/Caddyfile`. You then own restarts, backups and certificates.
