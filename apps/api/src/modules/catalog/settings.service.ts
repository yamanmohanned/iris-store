import { Inject, Injectable } from '@nestjs/common';
import { readSettings, writeSettings } from '@iris/database';
import { type Branding, DomainError, type StoreSettings } from '@iris/shared';
import { RateLimitService } from '../../common/rate-limit.service.js';
import { DB, type Db } from '../../database/database.module.js';
import { CatalogService } from './catalog.service.js';

@Injectable()
export class SettingsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(RateLimitService) private readonly rate: RateLimitService,
  ) {}

  /** البيع والتواصل؛ الهوية تبقى كما هي. */
  updateStore(settings: Omit<StoreSettings, 'branding'>) {
    return this.catalog.change(async (tx) => {
      const current = await readSettings(tx);
      await writeSettings(tx, { ...settings, ...(current.branding ? { branding: current.branding } : {}) });
    });
  }

  /** الشعار والخطوط؛ إعدادات البيع تبقى كما هي. */
  updateBranding(branding: Branding) {
    return this.catalog.change(async (tx) => {
      const current = await readSettings(tx);
      const { branding: _old, ...rest } = current;
      await writeSettings(tx, { ...rest, ...(Object.keys(branding).length ? { branding } : {}) });
    });
  }

  /** التحقق من قسيمة للزوار (رموز القسائم لا تُنشر في الكتالوج العام). */
  async checkCoupon(code: string, ip: string) {
    if (await this.rate.consume('coupon', ip, 30, 600)) throw new DomainError('محاولات كثيرة. حاول بعد قليل.', 429);
    const coupon = code ? await this.db.coupon.findUnique({ where: { code } }) : null;
    return { coupon: coupon ? { code: coupon.code, percent: coupon.percent, label: coupon.label } : null };
  }
}
