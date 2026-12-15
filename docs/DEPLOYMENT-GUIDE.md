# Deployment guide

One Linux server running Docker Compose: PostgreSQL, API, web, Caddy (automatic HTTPS) and a backup service.

> **Status:** CI builds both images, starts the whole stack (PostgreSQL, migrations, API, web, Caddy) and runs the smoke, SEO and security checks on every change; the last run on `main` passed. The server scripts (`backup.sh`, `deploy.sh`, `rollback.sh`, `restore.sh`, `verify-backup.sh`) are tested against stand-ins for Docker (`pnpm test:ops`). **Not yet exercised: a real server with a real domain, real e-mail and a real restore.** Do those once (§9, §12, §13) before announcing the store.

## 1. Choose the hosting

PHP shared hosting cannot run this application: it needs long-running Node.js processes, PostgreSQL and preferably Docker. Some shared plans (Namecheap included) run small Node.js apps through cPanel, but not Docker, and their PostgreSQL version may be old; that route is not supported here.

Use a virtual server (VPS) from any provider, or a managed container platform with managed PostgreSQL. This guide describes the VPS:

| | Minimum | Comfortable |
| --- | --- | --- |
| CPU / RAM | 2 vCPU, 2 GB plus 2 GB swap (builds need memory) | 2 vCPU, 4 GB |
| Disk | 30 GB SSD | 60 GB |
| System | Ubuntu 24.04 or 26.04 LTS, x86-64 or ARM64 | |

Choose a region near the customers. Prices change; compare current ones. Step by step for a DigitalOcean Droplet with a Namecheap domain: §15. Managed "app" platforms that rebuild the container on every release (DigitalOcean App Platform, for example) do not fit: the uploaded pictures live on a volume and would be lost.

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

**E-mail for new orders** (optional): set `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, `NOTIFY_EMAIL` and `SMTP_PORT`. **DigitalOcean blocks outbound ports 25, 465 and 587 on every Droplet**, so use a mail provider that offers **port 2525** (leave `SMTP_SECURE` empty) and add the provider's SPF/DKIM records to your domain. At start the API logs whether the mail server is reachable: `docker compose logs api | grep -i "mail server"`. Without working e-mail every order is still in the admin panel.

## 5. Domain and SSL

Create an `A` record (and `AAAA` for IPv6) for the domain pointing at the server. Caddy obtains and renews the certificate itself once ports 80 and 443 reach it; there is nothing to buy or install.

To serve the bare domain and `www` together, add an `A` record for `www` as well and list both names: `SITE_ADDRESS=example.com, www.example.com` (CI checks that the Caddyfile accepts this). Both addresses show the store and the canonical links point at `SITE_URL`, so search engines index one. A redirect from `www` to the bare domain would need a second site block in `infrastructure/docker/Caddyfile`.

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

Open `https://shop.example.com/admin/login`, enter the code (or your `OWNER_SETUP_CODE`) and choose the username and password. Do this immediately after the first start. Lost password:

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
sh infrastructure/scripts/verify-backup.sh      # newest dump and archive: recent and readable? exit status 1 = a problem
docker compose run --rm backup --once           # make a backup right now
```

A backup counts only after it was written completely and read back (`pg_restore` reads the whole dump, `tar -t` lists the archive); a failed run logs `backup FAILED`, leaves no half-written file and does not delete older backups. Run `verify-backup.sh` from cron every morning (`30 8 * * * cd ~/iris && sh infrastructure/scripts/verify-backup.sh`) and look at it after the first night.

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

The script dumps the database (and stops if the dump cannot be read back; the ten newest `backups/pre-deploy-*.dump` are kept), keeps the current images as `previous`, builds, applies migrations, restarts and waits for the health checks. If the build fails nothing running is touched. If the new version does not start, or is not healthy after five minutes, the previous images are started again and the script exits with an error. Expect a few seconds of interruption. After an error, read the log it printed before trying again.

## 13. Rollback

```bash
sh infrastructure/scripts/rollback.sh
```

Restores the previous images (without running the migrations of the new image again), waits until they are healthy and marks them as `latest`, so the next `deploy.sh` starts from a working state. It does **not** restore the database. If the release changed the schema, restore the `backups/pre-deploy-*.dump` made by the deploy with `restore.sh`, after checking out the previous commit. Orders placed since that dump are lost, so roll back quickly or fix forward.

## 14. Deployment package

The deliverable is the Git repository itself. To hand over an archive without history, local data or secrets:

```bash
git archive --format=zip --output=iris-store.zip HEAD
```

## 15. Step by step: Namecheap domain and DigitalOcean server

Prices checked in December 2026; look again before paying. Droplet **4 GB / 2 vCPU / 80 GB: 24 USD a month** (2 GB / 2 vCPU at 18 USD is the minimum, with the swap file below); weekly Droplet backups add 20 % of that. A `.com` costs roughly 6 to 18 USD a year at Namecheap, depending on offers and the renewal price.

### 15.1 Domain (Namecheap)

1. Create an account, verify the e-mail address, turn on two-factor sign-in.
2. Search the name and add the `.com` to the cart. Keep **Auto-Renew** and **Domain Privacy** on. Decline hosting, SSL, e-mail and PremiumDNS: Caddy issues the certificate for free, and the store cannot run on Namecheap shared hosting.
3. Pay with your own card or PayPal, then open the verification e-mail Namecheap sends to the registrant address and click the link. An unverified domain is suspended after a few days.

### 15.2 Server (DigitalOcean)

1. Create the account, add a payment method, turn on two-factor sign-in.
2. On your computer (PowerShell) make an SSH key and copy the public half:

   ```powershell
   ssh-keygen -t ed25519 -C "iris-store"
   Get-Content "$env:USERPROFILE\.ssh\id_ed25519.pub"
   ```

3. **Create → Droplets**: region **Frankfurt (FRA1)** (the nearest to Iraq; there is no Middle East region), image **Ubuntu 24.04 LTS**, **Basic → Regular**, 4 GB / 2 vCPU, **Backups: weekly**, authentication **SSH key** (paste the key), hostname `iris-store`. Note the IPv4 address.
4. **Networking → Firewalls**: allow inbound TCP 22 (your own address if it does not change), TCP 80, TCP 443 and UDP 443, and apply the firewall to the Droplet. Use this firewall, not `ufw`: Docker publishes ports around `ufw`.
5. **DNS** at Namecheap (Domain List → Manage → Advanced DNS, nameservers "Namecheap BasicDNS"): delete the default parking records and add `A` records `@` and `www` with the Droplet's IPv4 address. After about 30 minutes `nslookup example.com` must print that address.

### 15.3 First login, user, swap, Docker

```powershell
ssh root@SERVER_IP
```

```bash
adduser iris
usermod -aG sudo iris
rsync --archive --chown=iris:iris ~/.ssh /home/iris
```

Open a second window and check that `ssh iris@SERVER_IP` works. Only then, as `iris`:

```bash
printf 'PasswordAuthentication no\nPermitRootLogin no\n' | sudo tee /etc/ssh/sshd_config.d/00-iris.conf
sudo systemctl reload ssh
sudo apt update && sudo apt -y upgrade
sudo timedatectl set-timezone Asia/Baghdad
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Install Docker from Docker's own repository, exactly as <https://docs.docker.com/engine/install/ubuntu/> says (apt repository method), then `sudo usermod -aG docker iris`, sign in again and check `docker compose version`. (The `docker` group is equivalent to root: only `iris` belongs to it.)

### 15.4 Install and start the store

```bash
cd ~ && git clone <your repository URL> iris && cd iris
mkdir -p backups/migration
DOMAIN=example.com        # your domain
cp .env.example .env && chmod 600 .env
sed -i "s|^SITE_ADDRESS=.*|SITE_ADDRESS=$DOMAIN, www.$DOMAIN|" .env
sed -i "s|^SITE_URL=.*|SITE_URL=https://$DOMAIN|" .env
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 32)|" .env
sed -i "s|^APP_SECRET=.*|APP_SECRET=$(openssl rand -hex 32)|" .env
nano .env                 # e-mail settings (§4); keep a copy of the whole file in your password manager
docker compose up -d --build
docker compose ps
docker compose logs api | grep -i "setup code"
```

Without Git on the server (private repository): on your computer `git archive --format=tar.gz --output=iris-store.tar.gz origin/main`, then `scp iris-store.tar.gz iris@SERVER_IP:~/` and on the server `mkdir ~/iris && tar -xzf ~/iris-store.tar.gz -C ~/iris`.

Open `https://example.com/admin/login`, enter the setup code and choose your own user name and password (§7).

### 15.5 After the first start

```bash
curl -fsS https://example.com/api/v1/health/ready
sh infrastructure/scripts/verify-backup.sh      # about two minutes after the start; see §9
```

Copy `backups` to your own computer (`scp -r iris@SERVER_IP:~/iris/backups E:\`; the files hold customer data), add a DigitalOcean **Uptime check** for `/api/v1/health/ready`, and run the passive scan from your computer: `node scripts/qa/security-scan.mjs --base https://example.com`.

## 16. Before the store is announced (owner's list)

- **Settings → store settings**: your WhatsApp number (empty in the starter catalog, so no WhatsApp or phone links appear), delivery fee and free-delivery limit, Instagram account.
- **Products**: every starter product has stock 5 as a placeholder; set the real quantities and prices. Two hidden couple-ring pieces have no price: the admin panel refuses to show a product without one.
- **Wording that promises something**: "exchange within 7 days" appears in the header, footer, cart, FAQ and shipping policy (`apps/web/src/data/faq.ts` and the store components). Keep it only if it is your policy.
- Place a test order, check that the e-mail arrives (or read the log hint of §4), then cancel the order.
- One backup copy outside the server and one restore tried on another machine (§9).
- Set `SITE_URL` (§4) so the store can be indexed, add the site to Google Search Console and send `sitemap.xml`.
- Two-factor sign-in on the domain, server, GitHub and e-mail accounts.

## Automated deployment

CI (`.github/workflows/ci.yml`) tests every push and builds and smoke-tests the containers. It does not deploy: that needs your server address and an SSH key in GitHub secrets, and is worth adding once the server exists.

## Without Docker

Possible on any host with Node.js 24.11+ and PostgreSQL 16+: `pnpm install`, `pnpm build`, `pnpm db:migrate`, `node apps/api/dist/cli/seed.js`, then run `node apps/api/dist/main.js` and the Next.js standalone server under a process manager, behind a reverse proxy that follows `infrastructure/docker/Caddyfile`. You then own restarts, backups and certificates.
