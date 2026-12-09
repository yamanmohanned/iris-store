import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fail } from '../common/fail.js';

export const HTTP_FETCH = Symbol('HTTP_FETCH');
export type FetchLike = typeof fetch;

export interface GetResult {
  status: number;
  body: string | null;
  location: string | null;
}

/**
 * One HTTPS GET without following redirects (PHP `iris_http_get`). Body is returned as text or streamed to `sink`;
 * anything over `maxBytes` aborts with 413. Network failure → status 0.
 */
export async function httpGet(doFetch: FetchLike, url: string, opts: { sink?: string; maxBytes: number; timeoutMs: number }): Promise<GetResult> {
  if (!/^https:\/\//i.test(url)) return { status: 0, body: null, location: null };
  let res: Response;
  try {
    res = await doFetch(url, { redirect: 'manual', signal: AbortSignal.timeout(opts.timeoutMs), headers: { 'User-Agent': 'IrisStore/1.0' } });
  } catch {
    return { status: 0, body: null, location: null };
  }
  const location = res.headers.get('location');
  const reader = res.body?.getReader();
  let size = 0;
  const chunks: Buffer[] = [];
  const out = opts.sink ? fs.createWriteStream(opts.sink) : null;
  try {
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > opts.maxBytes) {
        await reader.cancel().catch(() => undefined);
        out?.destroy();
        fail('ملف الوسائط أكبر من المسموح.', 413);
      }
      if (out) {
        if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()));
      } else chunks.push(Buffer.from(value));
    }
    if (out) await new Promise<void>((resolve, reject) => out.end((e?: Error | null) => (e ? reject(e) : resolve())));
  } catch (e) {
    out?.destroy();
    if (e instanceof Error && e.name === 'Fail') throw e;
    return { status: 0, body: null, location: null }; // timeout / connection reset mid-body
  }
  return { status: res.status, body: out ? null : Buffer.concat(chunks).toString('utf8'), location };
}

export const tempName = (dir: string) => path.join(dir, `dl-${randomBytes(6).toString('hex')}.tmp`);
