import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';

/**
 * Sliding-window attempt limiter (PHP `iris_rate_limit`): at most `max` hits within `windowSeconds`
 * per `bucket` + subject. In-memory: counters restart with the process (documented, risk R-07).
 */
@Injectable()
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  private lastSweep = 0;

  private key(bucket: string, subject: string) {
    return `${bucket}:${createHash('sha256').update(subject).digest('hex')}`;
  }

  /** Returns true when the attempt is allowed (and counts it, unless `count` is false); false when over the limit. */
  allow(bucket: string, subject: string, max: number, windowSeconds: number, count = true): boolean {
    const now = Math.floor(Date.now() / 1000);
    const key = this.key(bucket, subject);
    const live = (this.hits.get(key) ?? []).filter((t) => t > now - windowSeconds);
    if (live.length >= max) {
      this.hits.set(key, live);
      return false;
    }
    if (count) live.push(now);
    this.hits.set(key, live);
    this.sweep(now);
    return true;
  }

  reset(bucket: string, subject: string): void {
    this.hits.delete(this.key(bucket, subject));
  }

  clear(): void {
    this.hits.clear();
  }

  /** Drops counters idle for more than a day (PHP prunes the same way). */
  private sweep(now: number) {
    if (now - this.lastSweep < 600) return;
    this.lastSweep = now;
    for (const [k, list] of this.hits) if (!list.length || Math.max(...list) < now - 86400) this.hits.delete(k);
  }
}
