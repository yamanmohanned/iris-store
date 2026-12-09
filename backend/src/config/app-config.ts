import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_CONFIG = Symbol('APP_CONFIG');

export interface SmtpConfig {
  /** e.g. smtps://user:pass@smtp.example.com:465 */
  url: string;
  /** Envelope/From address; defaults to no-reply@<site host> */
  from?: string;
}

export interface AppConfig {
  port: number;
  host: string;
  /** Guarded-JSON documents (same format as PHP `api/data`). */
  dataDir: string;
  /** Owner uploads (same layout as PHP `uploads/`). */
  uploadsDir: string;
  /** Built frontend (`dist/`). */
  webDir: string;
  /** Bundled seed.json + seo-pages.json. */
  assetsDir: string;
  admin: { username: string; password: string; name: string };
  /** Canonical origin, e.g. https://irisstore.com — '' keeps the site non-indexable. */
  siteUrl: string;
  /** Lower-case name of the ONE header that carries the real client IP behind a proxy, or ''. */
  trustedIpHeader: string;
  notifyEmail: string;
  smtp: SmtpConfig | null;
  shippingFee: number;
  freeShippingThreshold: number;
  /** Base URL of the Instagram Graph API (overridable for tests). */
  instagramGraphBase: string;
  /** bcrypt cost for new password hashes. */
  bcryptCost: number;
}

const SITE_URL = /^https?:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i;

function intEnv(env: NodeJS.ProcessEnv, key: string, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const raw = env[key];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${key} must be an integer between ${min} and ${max} (got "${raw}")`);
  return n;
}

/** Reads and validates configuration from environment variables. Throws a descriptive Error on invalid values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const cwd = process.cwd();
  const assetsDir = env.IRIS_ASSETS_DIR ? path.resolve(env.IRIS_ASSETS_DIR) : fileURLToPath(new URL('../../assets/', import.meta.url));

  const siteUrl = (env.IRIS_SITE_URL ?? '').trim().replace(/\/+$/, '');
  if (siteUrl && !SITE_URL.test(siteUrl)) throw new Error('IRIS_SITE_URL must be an origin only, e.g. https://example.com (no path)');

  const trustedIpHeader = (env.IRIS_TRUSTED_IP_HEADER ?? '').trim().toLowerCase();
  if (trustedIpHeader && !/^[a-z0-9-]+$/.test(trustedIpHeader)) throw new Error('IRIS_TRUSTED_IP_HEADER must be a single header name, e.g. cf-connecting-ip');

  const password = env.IRIS_ADMIN_PASSWORD ?? '';
  if (/^\$argon2/.test(password)) {
    throw new Error('IRIS_ADMIN_PASSWORD: argon2 hashes are not supported by the Node backend. Use a plain strong password or a bcrypt ($2y$) hash.');
  }

  const smtpUrl = (env.IRIS_SMTP_URL ?? '').trim();

  return {
    port: intEnv(env, 'PORT', 3000, 0, 65535),
    host: env.HOST ?? '127.0.0.1',
    dataDir: path.resolve(env.IRIS_DATA_DIR ?? path.join(cwd, 'storage', 'data')),
    uploadsDir: path.resolve(env.IRIS_UPLOADS_DIR ?? path.join(cwd, 'storage', 'uploads')),
    webDir: path.resolve(env.IRIS_WEB_DIR ?? path.join(cwd, '..', 'dist')),
    assetsDir,
    admin: {
      username: (env.IRIS_ADMIN_USERNAME ?? 'owner').trim() || 'owner',
      password,
      name: env.IRIS_ADMIN_NAME?.trim() || 'مالك المتجر',
    },
    siteUrl,
    trustedIpHeader,
    notifyEmail: (env.IRIS_NOTIFY_EMAIL ?? '').trim(),
    smtp: smtpUrl ? { url: smtpUrl, from: env.IRIS_SMTP_FROM?.trim() || undefined } : null,
    shippingFee: intEnv(env, 'IRIS_SHIPPING_FEE', 5000, 0, 10_000_000),
    freeShippingThreshold: intEnv(env, 'IRIS_FREE_SHIPPING_THRESHOLD', 50000, 0, 1_000_000_000),
    instagramGraphBase: (env.IRIS_INSTAGRAM_GRAPH_BASE ?? 'https://graph.instagram.com').replace(/\/+$/, ''),
    bcryptCost: intEnv(env, 'IRIS_BCRYPT_COST', 12, 4, 15),
  };
}
