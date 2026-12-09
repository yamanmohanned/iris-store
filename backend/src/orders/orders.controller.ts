import { Controller, Get, Inject, Post, Req } from '@nestjs/common';
import { Access } from '../common/access.js';
import { fail, ok } from '../common/fail.js';
import { clientIp, PUBLIC_BODY_MAX, readJsonBody, BODY_MAX, type Req as R } from '../common/http.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { RateLimiter } from '../rate-limit/rate-limiter.service.js';
import { OrdersService } from './orders.service.js';

@Controller('api/orders')
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly limiter: RateLimiter,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post()
  @Access('public')
  async create(@Req() req: R) {
    if (!this.limiter.allow('order', clientIp(req, this.config), 12, 3600)) fail('تم إرسال طلبات كثيرة من هذا الجهاز. حاول لاحقاً أو تواصل معنا هاتفياً.', 429);
    const body = await readJsonBody(req, PUBLIC_BODY_MAX);
    return ok({ order: await this.orders.create(body, String(req.headers.host ?? '')) });
  }

  @Get()
  @Access({ section: 'orders', level: 'view' })
  async list() {
    return ok({ orders: await this.orders.list() });
  }

  @Post('status')
  @Access({ section: 'orders', level: 'edit' })
  async setStatus(@Req() req: R) {
    return ok({ order: await this.orders.setStatus(await readJsonBody(req, BODY_MAX)) });
  }

  /** POST, not GET: the phone number never appears in a URL or a server log. */
  @Post('track')
  @Access('public')
  async track(@Req() req: R) {
    if (!this.limiter.allow('track', clientIp(req, this.config), 40, 600)) fail('محاولات كثيرة. حاول بعد قليل.', 429);
    const body = await readJsonBody(req, PUBLIC_BODY_MAX);
    const order = await this.orders.track(body, (tel) => {
      if (!this.limiter.allow('track-phone', `p:${tel}`, 20, 3600)) fail('محاولات كثيرة لهذا الرقم. حاول بعد ساعة أو تواصل معنا.', 429);
    });
    return ok({ order });
  }
}
