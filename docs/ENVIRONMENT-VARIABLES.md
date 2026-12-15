# Environment variables

Copy `.env.example` to `.env` in the repository root. `.env` is ignored by Git and by the Docker build. The API validates its settings at start and refuses to run with an invalid value.

## Used by Docker Compose

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `POSTGRES_PASSWORD` | yes | — | Database password. Letters and digits only (it is placed in a URL) |
| `APP_SECRET` | yes | — | At least 32 random characters; encrypts the stored Instagram token. Changing it disconnects Instagram. A value that looks like a placeholder is rejected in production |
| `SITE_ADDRESS` | no | `:80` | Domain Caddy serves and obtains a certificate for |
| `SITE_URL` | no | empty | Public `https://` address: canonical links, sitemap, indexing. Empty keeps search engines out |
| `OWNER_SETUP_CODE` | no | random, logged | Fixed one-time code for the first owner account |
| `ADMIN_USERNAME`, `ADMIN_NAME`, `ADMIN_PHONE`, `ADMIN_INITIAL_PASSWORD` | no | empty | Create the first owner from the environment instead of the setup code (used only while no owner exists). The password is temporary: the owner is forced to replace it (min 10 characters) before anything else works. Remove `ADMIN_INITIAL_PASSWORD` afterwards |
| `SMS_PROVIDER` | no | `console` | `console` (development: code printed in the log, nothing sent), `twilio`, or `http` (local gateway) |
| `SMS_API_KEY`, `SMS_SENDER`, `SMS_API_URL` | with `twilio`/`http` | empty | Twilio: key is `AccountSID:AuthToken`, sender is a number / sender id / `MG…` service. HTTP: `SMS_API_URL` (https) receives `{to, from, text}` with `Authorization: Bearer <SMS_API_KEY>`. Without a real provider in production, reset codes are not delivered |
| `STORE_TIMEZONE` | no | `Asia/Baghdad` | Report and backup time zone |
| `LOG_LEVEL` | no | `info` | `fatal` … `trace`, `silent` |
| `ENABLE_API_DOCS` | no | off in production | Publish Swagger UI |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, `NOTIFY_EMAIL` | no | port 587 | New-order e-mail. Without `SMTP_HOST` and `NOTIFY_EMAIL` no mail is sent |
| `BACKUP_HOUR`, `BACKUP_KEEP_DAYS` | no | 3, 14 | Nightly backup |
| `IRIS_API_IMAGE`, `IRIS_WEB_IMAGE` | no | `iris-*:latest` | Used by `rollback.sh` |

## Read by the applications

Set by Compose in production; useful in development or a manual installation.

| Name | Application | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | API | — (required) | PostgreSQL connection |
| `NODE_ENV` | both | `development` | `production` in containers |
| `API_PORT`, `API_HOST` | API | `4000`, `0.0.0.0` | Listen address |
| `TRUST_PROXY` | API | `0` | Number of reverse proxies in front (`1` with Caddy), used for client addresses in rate limits |
| `ALLOWED_ORIGINS` | API | empty | Extra browser origins, comma separated |
| `UPLOAD_DIR` | API | `.data/uploads` | Where uploads are stored |
| `THROTTLE_LIMIT` | API | `600` | Requests per minute per client |
| `API_INTERNAL_URL` | web | `http://127.0.0.1:4000` | How the web server reaches the API |
| `SITE_URL` | web | empty | As above |
| `WEB_PORT`, `PG_PORT` | `pnpm dev` | `3000`, `5439` | Development ports |

## Secrets

Keep `POSTGRES_PASSWORD`, `APP_SECRET`, `SMTP_PASSWORD`, `SMS_API_KEY`, `ADMIN_INITIAL_PASSWORD` and `OWNER_SETUP_CODE` in a password manager. Nothing secret is sent to the browser: the web app receives only `SITE_URL` and `API_INTERNAL_URL`. The Instagram access token is entered in the admin panel and stored encrypted; it is not an environment variable.
