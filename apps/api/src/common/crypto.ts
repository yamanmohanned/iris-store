import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');

export const randomHex = (bytes: number): string => randomBytes(bytes).toString('hex');

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(sha256(a), 'hex');
  const y = Buffer.from(sha256(b), 'hex');
  return timingSafeEqual(x, y);
}

/** رمز يسهل قراءته من السجل: بلا 0/O و1/I، بصيغة XXXX-XXXX. */
export function setupCode(): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const pick = () => Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join('');
  return `${pick()}-${pick()}`;
}

const key = (secret: string, purpose: string) => Buffer.from(hkdfSync('sha256', secret, 'iris-store', purpose, 32));

/** AES-256-GCM: iv.tag.data بترميز base64url. */
export function encrypt(plain: string, secret: string, purpose: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(secret, purpose), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

export function decrypt(payload: string, secret: string, purpose: string): string {
  const [iv, tag, data] = payload.split('.').map((s) => Buffer.from(s, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', key(secret, purpose), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/** HMAC-SHA256 بمفتاح من APP_SECRET: لبصمة رموز قصيرة (6 أرقام) لا تكفي معها SHA-256 وحدها لو تسرّبت القاعدة. */
export const hmacHex = (value: string, secret: string, purpose: string): string =>
  createHmac('sha256', Buffer.from(hkdfSync('sha256', secret, 'iris-store', purpose, 32)))
    .update(value)
    .digest('hex');

/** رمز رقمي من 6 خانات بتوزيع منتظم. */
export const sixDigitCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');
