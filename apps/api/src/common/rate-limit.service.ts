import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { DB, type Db } from '../database/database.module.js';

/**
 * حدود المحاولات المحفوظة في قاعدة البيانات (تبقى بعد إعادة التشغيل وتصلح لعدة نسخ من الخادم).
 * المحاولة تُحجز قبل الفحص داخل قفل على المفتاح، فلا تمر طلبات متوازية كلها قبل أن تُحسب.
 */
@Injectable()
export class RateLimitService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** true إن كان الحد قد بلغ (ولا تُحسب المحاولة)، وإلا تُحسب ويعاد false. */
  async consume(bucket: string, key: string, max: number, windowSeconds: number): Promise<boolean> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`rate:${bucket}:${key}`}, 0))`;
        const since = new Date(Date.now() - windowSeconds * 1000);
        await tx.rateLimitHit.deleteMany({ where: { bucket, key, createdAt: { lt: since } } });
        if ((await tx.rateLimitHit.count({ where: { bucket, key } })) >= max) return true;
        await tx.rateLimitHit.create({ data: { bucket, key } });
        return false;
      },
      { maxWait: 15_000, timeout: 15_000 },
    );
  }

  async reset(bucket: string, key: string): Promise<void> {
    await this.db.rateLimitHit.deleteMany({ where: { bucket, key } });
  }

  /** تنظيف دوري للمحاولات القديمة. */
  async purge(olderThanSeconds = 24 * 3600): Promise<void> {
    await this.db.rateLimitHit.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - olderThanSeconds * 1000) } } });
  }
}

@Global()
@Module({ providers: [RateLimitService], exports: [RateLimitService] })
export class RateLimitModule {}
