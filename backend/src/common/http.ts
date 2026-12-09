import type { Request, Response } from 'express';
import type { AppConfig } from '../config/app-config.js';
import type { Actor } from '../auth/auth.types.js';
import { Fail } from './fail.js';
import type { Json } from './fail.js';

export type Req = Request & { actor?: Actor };
export type Res = Response;

/** 4 MiB for panel routes (catalog save), 64 KiB for routes anonymous visitors can reach. */
export const BODY_MAX = 4 * 1024 * 1024;
export const PUBLIC_BODY_MAX = 64 * 1024;
const JSON_DEPTH = 32;

function depthOf(v: unknown): number {
  let max = 0;
  const stack: Array<[unknown, number]> = [[v, 1]];
  while (stack.length) {
    const [cur, d] = stack.pop()!;
    if (cur !== null && typeof cur === 'object') {
      max = Math.max(max, d);
      if (max > JSON_DEPTH) return max;
      for (const child of Object.values(cur)) stack.push([child, d + 1]);
    }
  }
  return max;
}

/** Reads the JSON request body (PHP `iris_body`): 413 when larger than `max`, 400 when not a JSON object/array. */
export async function readJsonBody(req: Request, max = BODY_MAX): Promise<Json> {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > max) throw new Fail('حجم البيانات المرسلة كبير جداً.', 413);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > max) throw new Fail('حجم البيانات المرسلة كبير جداً.', 413);
    chunks.push(chunk as Buffer);
  }
  let data: unknown;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Fail('صيغة البيانات غير صحيحة.');
  }
  if (data === null || typeof data !== 'object' || depthOf(data) > JSON_DEPTH) throw new Fail('صيغة البيانات غير صحيحة.');
  return data as Json;
}

/** Client IP for rate limits: the socket address, or the ONE configured trusted proxy header when it holds a valid IP. */
export function clientIp(req: Request, config: Pick<AppConfig, 'trustedIpHeader'>): string {
  const name = config.trustedIpHeader;
  if (name) {
    const raw = req.headers[name];
    const first = (Array.isArray(raw) ? raw[0] : raw)?.split(',')[0]?.trim();
    if (first && isIp(first)) return first;
  }
  const addr = req.socket.remoteAddress ?? '0.0.0.0';
  return addr.startsWith('::ffff:') ? addr.slice(7) : addr;
}

function isIp(v: string): boolean {
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(v) ? v.split('.').every((n) => Number(n) <= 255) : /^[0-9a-f:]+$/i.test(v) && v.includes(':') && v.length <= 45;
}

/** Was the request made over HTTPS (directly or via a proxy header)? Only affects the cookie `Secure` flag. */
export function isHttps(req: Request): boolean {
  if (req.secure) return true;
  const fwd = req.headers['x-forwarded-proto'];
  return String(Array.isArray(fwd) ? fwd[0] : (fwd ?? '')).toLowerCase() === 'https';
}

export function cookieValue(req: Request, name: string): string | null {
  const m = new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(req.headers.cookie ?? '');
  return m ? m[1] : null;
}

/** CSRF defence (PHP `iris_require_same_origin`): custom header + matching Origin host. */
export function requireSameOrigin(req: Request): void {
  if (req.headers['x-requested-with'] !== 'iris') throw new Fail('طلب غير مسموح.', 403);
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).hostname;
    } catch {
      originHost = null;
    }
    if (originHost !== host.replace(/:\d+$/, '')) throw new Fail('طلب غير مسموح.', 403);
  }
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
