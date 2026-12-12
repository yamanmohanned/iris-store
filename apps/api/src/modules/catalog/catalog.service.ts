import { Inject, Injectable } from '@nestjs/common';
import { type Tx, readCatalog } from '@iris/database';
import { buildCatalog, type CatalogData } from '@iris/shared';
import { DB, type Db } from '../../database/database.module.js';

const KEEP_SNAPSHOTS = 30;

@Injectable()
export class CatalogService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** ما يراه الزوار: بلا المسودات المخفية ولا أقسامها، وبلا رموز القسائم. */
  async publicCatalog(): Promise<CatalogData> {
    const full = buildCatalog(await readCatalog(this.db));
    return {
      categories: full.visibleCategories,
      products: full.visibleProducts,
      settings: { ...full.settings, coupons: {} },
    };
  }

  adminCatalog(): Promise<CatalogData> {
    return readCatalog(this.db);
  }

  /**
   * كل تعديل على الكتالوج يمر من هنا: معاملة واحدة بقفل يمنع تعديلين متزامنين،
   * ونسخة من الكتالوج قبل التعديل (تُحفظ آخر 30)، ويعاد الكتالوج بعد التعديل.
   */
  async change(apply: (tx: Tx) => Promise<void>, reason = 'change'): Promise<CatalogData> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('catalog', 0))`;
        const before = await readCatalog(tx);
        await tx.catalogSnapshot.create({ data: { reason, data: before as object } });
        await this.prune(tx, reason);
        await apply(tx);
        return readCatalog(tx);
      },
      { maxWait: 20_000, timeout: 60_000 },
    );
  }

  private async prune(tx: Tx, reason: string): Promise<void> {
    const old = await tx.catalogSnapshot.findMany({
      where: { reason },
      orderBy: { id: 'desc' },
      skip: KEEP_SNAPSHOTS,
      select: { id: true },
    });
    if (old.length) await tx.catalogSnapshot.deleteMany({ where: { id: { in: old.map((s) => s.id) } } });
  }
}
