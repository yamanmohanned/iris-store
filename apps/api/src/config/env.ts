import { resolve } from 'node:path';
import { z } from 'zod';

const flag = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : ['1', 'true', 'yes'].includes(v.toLowerCase())));

const optionalText = z
  .string()
  .optional()
  .transform((v) => v?.trim() || undefined);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  /** Secret used to encrypt stored integration tokens. */
  APP_SECRET: z.string().min(32, 'APP_SECRET must be at least 32 characters'),
  API_PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  API_HOST: z.string().default('0.0.0.0'),
  /** Public origin of the store, e.g. https://shop.example.com. Empty until the domain is set. */
  SITE_URL: optionalText,
  /** Extra browser origins allowed to call the API (comma separated). Same-origin needs nothing. */
  ALLOWED_ORIGINS: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  /** Number of reverse proxies in front of the API (client IP for rate limits). */
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
  UPLOAD_DIR: z.string().default('.data/uploads'),
  STORE_TIMEZONE: z.string().default('Asia/Baghdad'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Global requests per minute per client. Domain limits (login, orders…) are separate. */
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(600),
  ENABLE_API_DOCS: flag,
  /** Optional fixed one-time code for creating the owner account; generated and logged when empty. */
  OWNER_SETUP_CODE: optionalText,
  SMTP_HOST: optionalText,
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: flag,
  SMTP_USER: optionalText,
  SMTP_PASSWORD: optionalText,
  MAIL_FROM: optionalText,
  /** Address that receives an email for every new order. */
  NOTIFY_EMAIL: optionalText,
  /**
   * SMS gateway for password-reset codes: `console` (development: the code is logged, nothing is sent),
   * `twilio` (SMS_API_KEY = "AccountSID:AuthToken"; SMS_SENDER = sender number, alphanumeric id or MG… messaging service),
   * or `http` (a local gateway: POST JSON {to, from, text} to SMS_API_URL with "Authorization: Bearer SMS_API_KEY").
   */
  SMS_PROVIDER: z.enum(['console', 'twilio', 'http']).default('console'),
  SMS_API_KEY: optionalText,
  SMS_SENDER: optionalText,
  SMS_API_URL: optionalText,
  /** Optional first-run owner account (instead of the printed setup code). The password must be changed at first sign-in. */
  ADMIN_USERNAME: optionalText,
  ADMIN_NAME: optionalText,
  ADMIN_PHONE: optionalText,
  ADMIN_INITIAL_PASSWORD: optionalText,
});

export type Env = z.infer<typeof envSchema> & { uploadDir: string; apiDocs: boolean };

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration — ${problems}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production' && /change[-_ ]?me|example|local-only/i.test(env.APP_SECRET)) {
    throw new Error('APP_SECRET still holds a placeholder value; set a random secret before running in production.');
  }
  if (env.SMS_PROVIDER !== 'console' && (!env.SMS_API_KEY || !env.SMS_SENDER)) {
    throw new Error(`SMS_PROVIDER=${env.SMS_PROVIDER} needs SMS_API_KEY and SMS_SENDER.`);
  }
  if (env.SMS_PROVIDER === 'twilio' && !/^[^:\s]+:[^:\s]+$/.test(env.SMS_API_KEY ?? '')) {
    throw new Error('SMS_API_KEY for twilio must be "AccountSID:AuthToken".');
  }
  if (env.SMS_PROVIDER === 'http' && !/^https:\/\//.test(env.SMS_API_URL ?? '')) {
    throw new Error('SMS_PROVIDER=http needs an https SMS_API_URL.');
  }
  return { ...env, uploadDir: resolve(env.UPLOAD_DIR), apiDocs: env.ENABLE_API_DOCS ?? env.NODE_ENV !== 'production' };
}
