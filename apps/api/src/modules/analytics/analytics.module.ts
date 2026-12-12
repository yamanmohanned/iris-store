import { Controller, Get, Inject, Injectable, Module, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { readCategories, readProducts } from '@iris/database';
import { customersFrom, DomainError, ownerOverview, stockSummary } from '@iris/shared';
import { ENV, type Env } from '../../config/config.module.js';
import { DB, type Db } from '../../database/database.module.js';
import { Can, OwnerOnly } from '../auth/access.js';
import { OrdersModule } from '../orders/orders.module.js';
import { OrdersService } from '../orders/orders.service.js';

const RANGES = new Set([7, 30, 90]);

function parseDays(value: string | undefined): number | null {
  if (value === undefined || value === '') return 30;
  if (value === 'all') return null;
  const n = Number(value);
  if (!RANGES.has(n)) throw new DomainError('الفترة غير صالحة.');
  return n;
}

/** كل الأرقام محسوبة من سجلات قاعدة البيانات الفعلية (الطلبات والكتالوج). */
@Injectable()
export class AnalyticsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    @Inject(OrdersService) private readonly orders: OrdersService,
  ) {}

  async overview(days: number | null) {
    const [orders, products, categories] = await Promise.all([this.orders.list(), readProducts(this.db), readCategories(this.db)]);
    return ownerOverview(orders, products, categories, days, new Date(), this.env.STORE_TIMEZONE);
  }

  async customers() {
    return customersFrom(await this.orders.list());
  }

  async inventory() {
    const products = await readProducts(this.db);
    return { summary: stockSummary(products), products };
  }
}

@ApiTags('analytics')
@Controller('admin')
class AnalyticsController {
  constructor(@Inject(AnalyticsService) private readonly analytics: AnalyticsService) {}

  @Get('analytics/overview')
  @OwnerOnly()
  @ApiOperation({ summary: 'لوحة المالك: ملخص الفترة ومقارنتها والرسوم والترتيبات' })
  @ApiQuery({ name: 'days', required: false, enum: ['7', '30', '90', 'all'] })
  async overview(@Query('days') days?: string) {
    return { overview: await this.analytics.overview(parseDays(days)) };
  }

  @Get('customers')
  @OwnerOnly()
  @ApiOperation({ summary: 'الزبائن مجمّعين برقم الهاتف من الطلبات' })
  async customers() {
    return { customers: await this.analytics.customers() };
  }

  @Get('inventory')
  @Can('products', 'view')
  @ApiOperation({ summary: 'ملخص المخزون وكمياته' })
  inventory() {
    return this.analytics.inventory();
  }
}

@Module({ imports: [OrdersModule], controllers: [AnalyticsController], providers: [AnalyticsService] })
export class AnalyticsModule {}
