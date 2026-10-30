# Iris store — deploying on AWS

This is the AWS path for **آيريس ستور**. It reuses the production PHP backend unchanged, packaged as a hardened container, behind Caddy for HTTPS. Everything is created by one CloudFormation template, [`deploy/aws/cloudformation.yaml`](../deploy/aws/cloudformation.yaml). Security test results for this build are in [`SECURITY-REPORT.md`](SECURITY-REPORT.md) §6.

Shared hosting ([`DEPLOYMENT-RUNBOOK.md`](DEPLOYMENT-RUNBOOK.md)) remains a valid alternative. AWS gives full control of the PHP version (PHP2Shell is closed by construction), encrypted storage, automatic snapshots and alarms. The trade-off is a server that someone owns: OS updates are automatic here, but alarm e-mails must be read and the pinned images refreshed when advisories appear (§8).

---

## 1. What gets built

```
 visitors ──80/443──▶ Elastic IP ─▶ EC2 (Amazon Linux 2023, IMDSv2, no SSH)
                                      ├─ caddy  (Let's Encrypt HTTPS, HTTP→HTTPS, HSTS, www→apex)   ports 80/443 only
                                      └─ app    (Apache 2.4 + PHP 8.4.27, non-root, read-only filesystem, no capabilities)
                                            └─ /srv/iris  ← encrypted EBS data volume: orders, catalog, accounts, sessions, photos, certificates
 S3 (private, encrypted, versioned): releases/ (bundles you upload) and backups/ (daily data archive, 90 days)
 CloudWatch: container logs (30 days), alarms by e-mail · DLM: daily snapshots of the data volume (14 kept)
 Systems Manager: shell and deploy commands without SSH; the first owner password lives in Parameter Store
```

| Layer | Control |
| --- | --- |
| Network | Security group allows TCP 80/443 and UDP 443 in; nothing else (no port 22). Outbound limited to 80/443. S3 through a free gateway endpoint. |
| Instance | IMDSv2 required with hop limit 1, so containers cannot reach the instance's AWS credentials (blocks SSRF-to-credentials). Encrypted gp3 volumes. CPU credits `standard` (a flood slows the site instead of growing the bill). Security updates applied daily by `dnf-automatic`, reboot window Sunday 03:30 Baghdad time only when required. Hardware failure → automatic recovery; unresponsive → automatic reboot. |
| Containers | PHP image pinned by digest and refused at build time if older than the PHP2Shell fix. Apache runs as `www-data` on port 8080 with zero Linux capabilities, `no-new-privileges`, read-only root filesystem; only `api/data`, `uploads` and `/tmp` are writable. PHP: `open_basedir`, no `allow_url_fopen`, shell functions disabled, session upload progress off. Uploads directory: PHP engine off and security headers set in the server config, not in a writable `.htaccess`. |
| HTTPS | Caddy 2.11.7 (pinned by digest): automatic certificates, TLS 1.2/1.3 only (1.0/1.1 refused — tested), HSTS one year, slow-header timeout 10 s, 32 KB header limit, 48 MB body limit, `Server`/`Via`/`X-Powered-By` removed. Caddy overwrites `X-Real-IP` with the real client address; Apache trusts it only from the internal network (`mod_remoteip`), so rate limits see real visitors. |
| Secrets | No password in the bundle, the image, CloudFormation or user data. The first owner password is an SSM SecureString, written on the server to a `0400` file owned by `www-data` and mounted as a Docker secret (not an environment variable, so not visible in `docker inspect`). After the owner changes it in the admin panel it is stored hashed on the data volume. |
| IAM | The instance role can only: read `releases/*`, write `backups/*`, read the one password parameter, write to its log group, put the `IrisStore` disk metric, and use Session Manager. |
| Backups | Daily EBS snapshots of the data volume (DLM); daily `data/` archive to S3 taken under the same lock PHP uses for writes; the data volume and the bucket survive stack deletion (`Snapshot` / `Retain`). |
| Monitoring | Alarms (SNS e-mail): the server's own HTTPS probe fails twice in a row (every 5 min: certificate, Caddy, Apache/PHP, writable data disk), with an e-mail when it recovers; ≥ 20 server errors in 5 min; ≥ 30 failed/blocked admin logins in 5 min; data disk ≥ 80 %; failed EC2 status checks (automatic recovery or reboot). |
| Staging | `Stage=staging` stacks are never indexable: no canonical domain, every page `noindex`, robots.txt disallows everything. |

There is no database server: the shop stores JSON files on the data volume (see the README), so there are no database credentials, network rules or migrations to manage.

Rough monthly cost (check the AWS Pricing Calculator for your region): t4g.small ≈ USD 12–15, two 20 GB gp3 volumes ≈ 3–4, public IPv4 ≈ 3.6, snapshots, S3 and CloudWatch ≈ 1–3. **About USD 20–25 a month.** `t4g.micro` halves the instance cost and is enough for a small shop; it can be changed later with a stop/start.

Region: **me-central-1 (UAE)** is closest to Iraq but is an opt-in region (enable it under *Account → AWS Regions* first); **eu-central-1 (Frankfurt)** is a good default. Use the same region for every command below.

## 2. Before anything: the AWS account (owner's account, owner's card)

Do these with the owner at their own screen; never use the developer's card or root credentials.

1. Root user: strong unique password and **MFA**. Do not use root afterwards.
2. Create an administrator for day-to-day work through **IAM Identity Center** (or an IAM user) **with MFA**. The developer gets their own user, removed after hand-over.
3. **Billing → Budgets**: a monthly cost budget (for example USD 30) with e-mail alerts at 80 % and 100 %.
4. Optional but recommended: enable **GuardDuty** (threat detection, free 30-day trial) and **IAM Access Analyzer**.

Install the AWS CLI v2 on the developer machine and sign in (`aws configure sso` or access keys of the developer's MFA-protected user).

## 3. First owner password (Parameter Store)

Easiest in the console: *Systems Manager → Parameter Store → Create parameter*, name `/iris-store/admin-password`, type **SecureString**, value = a strong password (8+ characters, not common, must not contain the admin username). The server refuses a weak one, and the admin login then answers «لم تُضبط كلمة مرور المالك بعد».

CLI alternative without leaving the password in shell history:

```bash
aws ssm put-parameter --region eu-central-1 --name /iris-store/admin-password --type SecureString --value file://first-password.txt
```

Then delete `first-password.txt`.

## 4. Create the stack

Get the current Amazon Linux 2023 image (it is fixed in the stack so updates never replace the server; the OS updates itself in place):

```bash
aws ssm get-parameter --region eu-central-1 --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64 --query Parameter.Value --output text
```

Create the stack (or upload the template in the CloudFormation console with the same parameters):

```bash
aws cloudformation deploy --region eu-central-1 --stack-name iris-store --template-file deploy/aws/cloudformation.yaml --capabilities CAPABILITY_IAM --parameter-overrides DomainName=example.com AdminUsername=CHOOSE-A-NAME AmiId=ami-XXXXXXXX AlarmEmail=owner@example.com
```

- `Stage`: `production` for the live shop only. Any other stack (a staging or test copy) must use `Stage=staging` with its own domain, for example `--stack-name iris-staging … Stage=staging DomainName=staging.example.com`; search engines are then told not to index it.
- `AdminUsername`: pick something other than `owner`. The account lock (20 wrong passwords in 15 minutes) can be triggered by anyone who knows the name; a non-obvious name prevents that.
- `Architecture` defaults to `arm64` with `InstanceType` `t4g.small`. For `t3.*` use `Architecture=amd64` and the `…-x86_64` image.
- The stack waits until the server has installed everything and mounted the data volume (about 5–10 minutes). If it fails, read `/var/log/iris-bootstrap.log` through Session Manager before deleting the stack.
- Confirm the SNS subscription e-mail that AWS sends to `AlarmEmail`.

Outputs: `ElasticIp`, `ReleaseBucket`, `InstanceId`, `DeployCommand`, `ShellCommand`.

## 5. DNS, build, upload, deploy

1. At the domain registrar (or Route 53), create **A records** for `example.com` and `www.example.com` pointing at `ElasticIp` (TTL 300). Caddy obtains the certificate automatically once these resolve; nothing else is needed for HTTPS.
2. Build the bundle on the developer machine (commit first so the version is traceable):

```bash
npm ci
```

```bash
npm run package:aws
```

This runs the normal checks and build, then writes `release/iris-store-aws.tar.gz` and its `.sha256`. The bundle contains no password and no domain.

3. Upload as `latest` and keep a named copy for rollbacks:

```bash
aws s3 cp release/iris-store-aws.tar.gz s3://BUCKET/releases/latest.tar.gz
```

```bash
aws s3 cp release/iris-store-aws.tar.gz.sha256 s3://BUCKET/releases/latest.tar.gz.sha256
```

```bash
aws s3 cp release/iris-store-aws.tar.gz s3://BUCKET/releases/2026-10-30-COMMIT.tar.gz
```

4. Deploy: run the `DeployCommand` output, then read the result:

```bash
aws ssm get-command-invocation --region eu-central-1 --instance-id INSTANCE --command-id COMMAND_ID --query '[Status,StandardOutputContent,StandardErrorContent]' --output text
```

`iris-deploy` verifies the checksum, refreshes the first password from Parameter Store, builds the image, starts both containers, waits for the health check, checks that Caddy redirects HTTP, and keeps the last five releases. It prints a note if HTTPS is not ready yet (normal until DNS points at the server).

## 6. Launch checks (from the developer machine)

Safe on the live shop (read-only):

```bash
node scripts/qa/security-scan.mjs https://example.com
```

```bash
node scripts/qa/seo-check.mjs https://example.com https://example.com
```

```bash
node scripts/qa/sweep-routes.mjs https://example.com
```

```bash
node scripts/qa/vendor-scan-check.mjs https://example.com
```

Then sign in at `https://example.com/admin/login` with `AdminUsername` and the Parameter Store password, **change the password immediately** (Settings → Account), and confirm the admin home shows no red PHP notice. The active scans (`security-scan --owner`, `api-contract`, `flow-*`) create data and reset the store: run them only on a separate `Stage=staging` stack, never on the live shop. On a staging stack, `node scripts/qa/seo-check.mjs https://staging.example.com` (no second argument) must pass: it checks that nothing is indexable.

Before every release the same suites run offline against the exact bundle: `npm run package:aws` then `node scripts/qa/aws-stack.mjs` (Docker required; CI does this on every pull request). That covers the containers, Caddy, PHP and the shop, not the AWS resources themselves.

## 7. Day-to-day operations

| Task | How |
| --- | --- |
| New release | §5 steps 2–4. |
| Roll back | `aws ssm send-command … --parameters commands='/opt/iris/bin/iris-deploy --rollback'` (previous release on the server), or deploy a named key: `commands='/opt/iris/bin/iris-deploy releases/2026-10-30-COMMIT.tar.gz'`. Data is never touched by a deploy or rollback. |
| Shell on the server | `ShellCommand` output (Session Manager; needs the Session Manager plugin for the AWS CLI), then `sudo -i`. |
| Logs | CloudWatch → Log groups → `/iris-store/<stack>`. Logs Insights examples: `filter status >= 500` · `filter request.uri like /auth\/login/ and status in [401, 429] \| stats count() by request.remote_ip`. |
| Owner forgot the password | Update the Parameter Store value, run `iris-deploy` (refreshes the secret), then in a shell: `rm /srv/iris/data/auth.php`. The Parameter Store password works again; change it after signing in. Staff passwords are reset by the owner in the admin panel. |
| Disk getting full (alarm) | EC2 → Volumes → `<stack>-data` → Modify → larger size; then in a shell `sudo xfs_growfs /srv/iris`. No downtime. |
| Restore today's data | Shell: `aws s3 ls s3://BUCKET/backups/` → `aws s3 cp s3://BUCKET/backups/…-data.tar.gz /tmp/d.tgz` → `cd /opt/iris/current && docker compose --project-name iris --env-file /opt/iris/iris.env -f compose.yaml -f compose.aws.yaml stop app` → `tar -xzf /tmp/d.tgz -C /srv/iris` → `… start app`. |
| Restore photos or everything | EC2 → Snapshots (tag `iris-backup`) → Create volume in the instance's AZ → attach as `/dev/sdg` → `mount /dev/sdg /mnt` → copy what is needed from `/mnt` into `/srv/iris` → unmount, detach, delete the temporary volume. |
| Instagram token | Unchanged from shared hosting (admin → Settings → Instagram); stored on the data volume. |
| "Site down" alarm | Shell: `sudo systemctl status iris-health` and `journalctl -u iris-health -n 20` show the last probe's error; `cd /opt/iris/current && sudo docker compose --project-name iris --env-file /opt/iris/iris.env -f compose.yaml -f compose.aws.yaml ps` shows the containers; restart with `… up -d`. A certificate problem appears in the `caddy` log stream. |

## 8. Keeping it secure after launch

- **Images and pins** (check monthly and whenever a PHP or Caddy advisory appears): `deploy/aws/Dockerfile` (`php:8.4.x-apache@sha256:…`, and the minimum version in the `php -r` line), `deploy/aws/compose.yaml` (`caddy:2.x-alpine@sha256:…`), and the Compose plugin version and checksums in the template's `ComposeBinary` mapping. Get a digest with `docker buildx imagetools inspect php:8.4.NN-apache`. Then rebuild and deploy (§5). The OS itself updates automatically.
- **After a suspected compromise:** rotate the owner and staff passwords and the Instagram token; take a manual snapshot for investigation; rebuild from a clean release (`iris-deploy releases/<known-good>.tar.gz`) or a new stack restored from a snapshot taken before the incident; review CloudWatch logs and CloudTrail event history.
- **People:** remove the developer's IAM access after hand-over; keep MFA on every user; keep the budget alert.

## 9. Options for later

- **CloudFront + AWS WAF** in front (managed rule groups, rate-based rules, edge caching), about USD 8–15/month more. Requirements: forward the `Host` header to the origin (the server redirects any other host to the configured domain), keep Caddy's certificate valid for that host, restrict the security group to the CloudFront origin-facing prefix list, and replace `header_up X-Real-IP {remote_host}` in the Caddyfile with the viewer address from `CloudFront-Viewer-Address` (with `trusted_proxies` set to CloudFront ranges). Test on staging first.
- **No server to patch:** the same container runs on ECS Fargate with EFS for `/srv/iris` and an Application Load Balancer with an ACM certificate (and optional WAF). About USD 35–45/month; keep one task (file storage expects a single writer).
- **Order e-mails:** PHP's `mail()` has no mail server inside the container, so new-order e-mails are not sent on AWS (orders always appear in the admin panel). To enable them, verify the domain in Amazon SES and add an SMTP relay (for example `msmtp`) to the image.

## 10. Removing everything

Delete the stack in CloudFormation. The S3 bucket (releases and backups) and a final snapshot of the data volume are kept on purpose; delete them by hand once they are no longer needed. The Parameter Store password is not part of the stack; delete it separately.
