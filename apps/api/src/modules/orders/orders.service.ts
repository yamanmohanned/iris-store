import { Inject, Injectable } from '@nestjs/common';
import { readSettings, type Tx } from '@iris/database';
import {
  DomainError,
  isGovernorate,
  MAX_OPEN_PER_PHONE,
  MAX_PIECES,
  type NewOrderInput,
  type Order,
  type OrderStatus,
  orderTotals,
  releasesStock,
  shippingFeeFor,
} from '@iris/shared';
import { RateLimitService } from '../../common/rate-limit.service.js';
import { DB, type Db } from '../../database/database.module.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { orderInclude, publicOrder, toOrder } from './order.mapper.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const TX = { maxWait: 15_000, timeout: 30_000 };

@Injectable()
export class OrdersService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(RateLimitService) private readonly rate: RateLimitService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  /** حد الطلبات من الجهاز الواحد، يُحسب قبل التحقق من البيانات. */
  async checkCreateRate(ip: string): Promise<void> {
    if (await this.rate.consume('order', ip, 12, 3600)) {
      throw new DomainError('تم إرسال طلبات كثيرة من هذا الجهاز. حاول لاحقاً أو تواصل معنا هاتفياً.', 429);
    }
  }

  /**
   * الأسعار تُحسب من قاعدة البيانات (لا يُوثق بسعر المتصفح)، والكمية تُحجز داخل المعاملة نفسها
   * وصفوف المنتجات مقفلة، فلا يبيع طلبان متزامنان آخر قطعة مرتين.
   */
  async create(input: NewOrderInput, idempotencyKey: string | null): Promise<Order> {
    const phone = input.customer.phone;
    const { order, created } = await this.db.$transaction(async (tx) => {
      // طلبات الرقم نفسه تتسلسل: حد الطلبات المعلقة وإعادة الإرسال يُفحصان بلا تسابق
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`order:${phone}`}, 0))`;
      if (idempotencyKey) {
        const existing = await tx.order.findUnique({ where: { idempotencyKey }, include: orderInclude });
        if (existing) {
          if (existing.customerPhone !== phone) throw new DomainError('تعذر إرسال الطلب. حدّث الصفحة وحاول مجدداً.', 409);
          return { order: toOrder(existing), created: false };
        }
      }
      return { order: await this.reserve(tx, input, idempotencyKey), created: true };
    }, TX);
    if (created) void this.notifications.orderPlaced(order);
    return order;
  }

  private async reserve(tx: Tx, input: NewOrderInput, idempotencyKey: string | null): Promise<Order> {
    const phone = input.customer.phone;
    const open = await tx.order.count({
      where: { customerPhone: phone, status: 'pending', createdAt: { gt: new Date(Date.now() - DAY_MS) } },
    });
    if (open >= MAX_OPEN_PER_PHONE) {
      throw new DomainError('لديكِ طلبات سابقة بهذا الرقم لم نجهّزها بعد. سنتواصل معكِ قريباً، أو راسلينا لإضافة القطع إلى طلبكِ.', 429);
    }

    // القفل بترتيب ثابت يمنع الانتظار المتبادل بين طلبين فيهما المنتجان نفساهما
    const ids = [...new Set(input.lines.map((l) => l.productId))].sort();
    await tx.$queryRaw`SELECT id FROM products WHERE id = ANY(${ids}) ORDER BY id FOR UPDATE`;
    const products = new Map(
      (await tx.product.findMany({ where: { id: { in: ids } }, include: { category: { select: { hidden: true } } } })).map((p) => [
        p.id,
        p,
      ]),
    );

    const stock = new Map([...products.values()].map((p) => [p.id, p.stock]));
    let pieces = 0;
    const items = input.lines.map((line, position) => {
      const p = products.get(line.productId);
      if (!p) throw new DomainError('إحدى القطع لم تعد متوفرة في المتجر. حدّث السلة وحاول مجدداً.', 409);
      if (p.hidden || p.category.hidden) throw new DomainError(`القطعة «${p.shortName}» لم تعد معروضة للبيع.`, 409);
      pieces += line.qty;
      if (pieces > MAX_PIECES) throw new DomainError(`الطلب الواحد حتى ${MAX_PIECES} قطعة. للطلبات الأكبر تواصلي معنا مباشرة.`);
      const left = stock.get(p.id)!;
      if (line.qty > left) {
        throw new DomainError(`الكمية المطلوبة من «${p.shortName}» غير متوفرة حالياً (المتوفر: ${left}).`, 409);
      }
      stock.set(p.id, left - line.qty);
      return {
        position,
        productRef: p.id,
        productId: p.id,
        name: p.shortName,
        sku: p.sku,
        image: p.image,
        qty: line.qty,
        price: p.price,
        ...(line.options ? { options: line.options } : {}),
      };
    });

    const settings = await readSettings(tx);
    const code = input.couponCode;
    const coupon = code ? settings.coupons[code] : undefined;
    if (code && !coupon) throw new DomainError(`القسيمة ${code} لم تعد صالحة. أزلها من السلة وحاول مجدداً.`, 409);
    const subtotal = items.reduce((n, i) => n + i.price * i.qty, 0);
    const governorate = input.delivery.governorate;
    if (!isGovernorate(governorate)) throw new DomainError('اختاري المحافظة من القائمة.');
    if (settings.deliveryZones?.[governorate]?.disabled) {
      throw new DomainError(`التوصيل إلى ${governorate} متوقف حالياً. تواصلي معنا لترتيب بديل.`, 409);
    }
    const { discount, shipping, total } = orderTotals(subtotal, coupon?.percent ?? 0, {
      ...settings,
      shippingFee: shippingFeeFor(settings, governorate),
    });

    const customer = await tx.customer.upsert({
      where: { phone },
      create: { phone, name: input.customer.name, email: input.customer.email ?? null },
      update: { name: input.customer.name, ...(input.customer.email ? { email: input.customer.email } : {}) },
    });
    const row = await tx.order.create({
      data: {
        customerId: customer.id,
        customerName: input.customer.name,
        customerPhone: phone,
        customerEmail: input.customer.email ?? null,
        governorate: input.delivery.governorate,
        district: input.delivery.district,
        neighborhood: input.delivery.neighborhood,
        landmark: input.delivery.landmark,
        details: input.delivery.details ?? null,
        notes: input.delivery.notes ?? null,
        payment: input.payment,
        subtotal,
        discount,
        shipping,
        total,
        couponCode: code ?? null,
        idempotencyKey,
        items: { create: items },
      },
      include: orderInclude,
    });
    for (const [id, left] of stock) await tx.product.update({ where: { id }, data: { stock: left } });
    return toOrder(row);
  }

  async list(): Promise<Order[]> {
    const rows = await this.db.order.findMany({ include: orderInclude, orderBy: { id: 'desc' } });
    return rows.map(toOrder);
  }

  async get(id: number): Promise<Order> {
    const row = await this.db.order.findUnique({ where: { id }, include: orderInclude });
    if (!row) throw new DomainError('الطلب غير موجود.', 404);
    return toOrder(row);
  }

  /** الإلغاء/الإرجاع يعيد الكمية للمخزون، والتراجع عنه يحجزها من جديد — مرة واحدة مهما تكرر الطلب. */
  async setStatus(id: number, status: OrderStatus): Promise<Order> {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id} FOR UPDATE`;
      const current = await tx.order.findUnique({ where: { id }, include: orderInclude });
      if (!current) throw new DomainError('الطلب غير موجود.', 404);
      const row = await tx.order.update({ where: { id }, data: { status, updatedAt: new Date() }, include: orderInclude });
      if (releasesStock(current.status) !== releasesStock(status)) {
        await this.adjustStock(tx, current.items, releasesStock(status) ? 1 : -1);
      }
      return toOrder(row);
    }, TX);
  }

  private async adjustStock(tx: Tx, items: Array<{ productId: string | null; qty: number }>, sign: 1 | -1): Promise<void> {
    const delta = new Map<string, number>();
    for (const i of items) if (i.productId) delta.set(i.productId, (delta.get(i.productId) ?? 0) + sign * i.qty);
    const ids = [...delta.keys()].sort();
    if (!ids.length) return;
    await tx.$queryRaw`SELECT id FROM products WHERE id = ANY(${ids}) ORDER BY id FOR UPDATE`;
    // المخزون لا ينزل تحت الصفر ولو عُدِّلت الكمية يدوياً بعد الإلغاء
    for (const id of ids) {
      await tx.$executeRaw`UPDATE products SET stock = GREATEST(0, stock + ${delta.get(id)!}::int) WHERE id = ${id}`;
    }
  }

  /** تتبع الزبون: رقم الطلب ورقم الهاتف معاً. */
  async track(id: number, phone: string) {
    // أرقام الطلبات متسلسلة: من يعرف هاتف شخص لا يجرّب أرقام الطلبات بلا حد حتى لو بدّل عنوانه
    if (await this.rate.consume('track-phone', phone, 20, 3600)) {
      throw new DomainError('محاولات كثيرة لهذا الرقم. حاول بعد ساعة أو تواصل معنا.', 429);
    }
    const row = id <= 2_147_483_647 ? await this.db.order.findFirst({ where: { id, customerPhone: phone }, include: orderInclude }) : null;
    if (!row) throw new DomainError('لم نجد طلباً بهذا الرقم وهذا الهاتف.', 404);
    return publicOrder(toOrder(row));
  }

  async checkTrackRate(ip: string): Promise<void> {
    if (await this.rate.consume('track', ip, 40, 600)) throw new DomainError('محاولات كثيرة. حاول بعد قليل.', 429);
  }
}
