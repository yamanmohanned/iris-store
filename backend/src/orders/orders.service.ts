import { Inject, Injectable } from '@nestjs/common';
import { fail, type Json } from '../common/fail.js';
import { asciiUpper, empty, int, isArr, phone, str, mbLen } from '../common/validators.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { DOCUMENT_STORE, type DocumentStore } from '../storage/document-store.js';

export const ORDER_STATUSES = ['pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled', 'returned'] as const;
const RELEASED = ['cancelled', 'returned'];
const PUBLIC_FIELDS = ['id', 'createdAt', 'updatedAt', 'status', 'payment', 'lines', 'subtotal', 'discount', 'shipping', 'total', 'couponCode'];
const FIRST_ORDER_ID = 1055;
const DAY_MS = 24 * 3600 * 1000;
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

interface OrdersDoc {
  next: number;
  orders: Json[];
}

const items = (v: unknown): unknown[] => (Array.isArray(v) ? v : isArr(v) ? Object.values(v) : []);
const roundHalfAway = (n: number) => (n < 0 ? -Math.round(-n) : Math.round(n));

@Injectable()
export class OrdersService {
  constructor(
    @Inject(DOCUMENT_STORE) private readonly store: DocumentStore,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly catalog: CatalogService,
    private readonly mail: NotificationsService,
  ) {}

  private async doc(): Promise<OrdersDoc> {
    const d = await this.store.read<OrdersDoc>('orders');
    return d && Array.isArray(d.orders) ? { next: Number(d.next) || FIRST_ORDER_ID, orders: d.orders } : { next: FIRST_ORDER_ID, orders: [] };
  }

  async list(): Promise<Json[]> {
    return (await this.doc()).orders;
  }

  /** Customer checkout (PHP `route_order_create` after the rate limit and body read). */
  async create(body: Json, hostHeader = ''): Promise<Json> {
    const c: Json = isArr(body.customer) ? body.customer : {};
    const d: Json = isArr(body.delivery) ? body.delivery : {};

    const name = str(c.name, 80, true, 'اسم المستلم');
    if (mbLen(name) < 2) fail('يرجى إدخال الاسم الكامل للمستلم.');
    const tel = phone(c.phone);
    if (!tel) fail('رقم الهاتف غير صحيح (مثال: 07701234567).');
    const email = str(c.email, 120);
    if (email !== '' && !EMAIL.test(email)) fail('صيغة البريد الإلكتروني غير صحيحة.');
    const customer: Json = { name, phone: tel };
    if (email !== '') customer.email = email;

    const delivery: Json = {
      governorate: str(d.governorate, 40, true, 'المحافظة'),
      district: str(d.district, 80, true, 'المدينة أو القضاء'),
      neighborhood: str(d.neighborhood, 120, false, 'الحي'),
      landmark: str(d.landmark, 200, true, 'أقرب نقطة دالة'),
    };
    for (const [k, max] of [['details', 300], ['notes', 500]] as const) {
      const v = str(d[k], max);
      if (v !== '') delivery[k] = v;
    }

    // Cash on delivery is the only enabled method: an order tagged "card" with no real payment could be shipped as paid.
    const payment = body.payment !== undefined && body.payment !== null ? String(body.payment) : 'cod';
    if (payment !== 'cod') fail('طريقة الدفع غير مدعومة.');
    const rawLines = isArr(body.lines) ? items(body.lines) : [];
    if (!rawLines.length || rawLines.length > 30) fail('السلة فارغة أو تحتوي قطعاً أكثر من المسموح.');
    const couponCode = asciiUpper(str(body.couponCode, 24));

    const order = await this.store.transaction(async () => {
      const catalog = await this.catalog.current();
      if (!catalog) fail('المتجر غير جاهز لاستقبال الطلبات بعد.', 503);
      const byId = new Map<string, Json>();
      for (const p of catalog.products) byId.set(String(p.id), p);
      const visibleCats = new Set<string>();
      for (const cat of catalog.categories) if (!cat.hidden) visibleCats.add(String(cat.slug));

      // Pending orders of this phone in the last day: stops fake orders from locking stock.
      const store = await this.doc();
      const open = store.orders.filter((o) => o.customer?.phone === tel && o.status === 'pending' && Date.parse(o.createdAt) > Date.now() - DAY_MS).length;
      if (open >= 3) fail('لديكِ طلبات سابقة بهذا الرقم لم نجهّزها بعد. سنتواصل معكِ قريباً، أو راسلينا لإضافة القطع إلى طلبكِ.', 429);

      const outLines: Json[] = [];
      const wanted = new Map<string, number>();
      let pieces = 0;
      for (const line of rawLines) {
        if (!isArr(line)) fail('بيانات السلة غير صالحة.');
        const l = line as Json;
        const pid = l.productId !== undefined && l.productId !== null ? String(l.productId) : '';
        const p = byId.get(pid);
        if (!p) fail('إحدى القطع لم تعد متوفرة في المتجر. حدّث السلة وحاول مجدداً.', 409);
        if (!empty(p.hidden) || !visibleCats.has(String(p.category))) fail(`القطعة «${p.shortName}» لم تعد معروضة للبيع.`, 409);
        const qty = int(l.qty ?? 1, 1, 10, 'الكمية');
        pieces += qty;
        if (pieces > 50) fail('الطلب الواحد حتى 50 قطعة. للطلبات الأكبر تواصلي معنا مباشرة.');
        wanted.set(pid, (wanted.get(pid) ?? 0) + qty);
        const stock = Math.trunc(Number(p.stock)) || 0;
        if (wanted.get(pid)! > stock) fail(`الكمية المطلوبة من «${p.shortName}» غير متوفرة حالياً (المتوفر: ${stock}).`, 409);
        const options: Json = {};
        if (isArr(l.options)) {
          for (const k of ['metal', 'size']) {
            const v = str((l.options as Json)[k], 80);
            if (v !== '') options[k] = v;
          }
        }
        const outLine: Json = { productId: pid, name: p.shortName, sku: p.sku ?? '', image: p.image, qty, price: Math.trunc(Number(p.price)) };
        if (Object.keys(options).length) outLine.options = options;
        outLines.push(outLine);
      }

      const settings: Json = isArr(catalog.settings) ? catalog.settings : {};
      const fee = settings.shippingFee !== undefined && settings.shippingFee !== null ? Math.trunc(Number(settings.shippingFee)) : this.config.shippingFee;
      const threshold =
        settings.freeShippingThreshold !== undefined && settings.freeShippingThreshold !== null ? Math.trunc(Number(settings.freeShippingThreshold)) : this.config.freeShippingThreshold;
      const coupons: Json = isArr(settings.coupons) ? settings.coupons : {};

      const subtotal = outLines.reduce((n, l) => n + l.price * l.qty, 0);
      let discount = 0;
      if (couponCode !== '') {
        if (!Object.hasOwn(coupons, couponCode)) fail(`القسيمة ${couponCode} لم تعد صالحة. أزلها من السلة وحاول مجدداً.`, 409);
        discount = roundHalfAway((subtotal * Math.trunc(Number(coupons[couponCode].percent))) / 100);
      }
      const after = subtotal - discount;
      const shipping = threshold > 0 && after >= threshold ? 0 : fee;

      const id = store.next;
      const order: Json = {
        id,
        createdAt: new Date().toISOString(),
        status: 'pending',
        customer,
        delivery,
        payment,
        lines: outLines,
        subtotal,
        discount,
        shipping,
        total: after + shipping,
      };
      if (couponCode !== '') order.couponCode = couponCode;
      store.orders.unshift(order);
      store.next = id + 1;
      await this.store.write('orders', store);

      // Reserve the stock.
      for (const [pid, qty] of wanted) {
        const p = byId.get(pid)!;
        p.stock = Math.max(0, (Math.trunc(Number(p.stock)) || 0) - qty);
      }
      await this.catalog.writeLocked(catalog);
      return order;
    });

    void this.mail.newOrder(order, hostHeader);
    return order;
  }

  /** Staff changes an order's status; cancelling/returning gives the stock back, undoing that takes it again. */
  async setStatus(body: Json): Promise<Json> {
    const id = int(body.id ?? 0, 1, Number.MAX_SAFE_INTEGER, 'رقم الطلب');
    const status = body.status !== undefined && body.status !== null ? String(body.status) : '';
    if (!(ORDER_STATUSES as readonly string[]).includes(status)) fail('حالة الطلب غير معروفة.');
    return this.store.transaction(async () => {
      const doc = await this.doc();
      const order = doc.orders.find((o) => Number(o.id) === id);
      if (!order) fail('الطلب غير موجود.', 404);
      const was = order.status as string;
      order.status = status;
      order.updatedAt = new Date().toISOString();
      await this.store.write('orders', doc);
      const wasReleased = RELEASED.includes(was);
      const isReleased = RELEASED.includes(status);
      if (wasReleased !== isReleased) await this.catalog.adjustStock(order.lines, isReleased ? 1 : -1);
      return order;
    });
  }

  /** Public tracking by order number + phone; returns only the non-personal fields. */
  async track(body: Json, onPhone: (phone: string) => void): Promise<Json> {
    const rawId = typeof body.id === 'string' || typeof body.id === 'number' ? String(body.id) : '';
    const id = Number(rawId.replace(/\D+/g, '').slice(0, 12)) || 0;
    const tel = phone(typeof body.phone === 'string' ? body.phone : '');
    if (!id || !tel) fail('يرجى إدخال رقم الطلب ورقم الهاتف المستخدم فيه.');
    // Order numbers are sequential: someone who knows a phone number must not enumerate order numbers without limit.
    onPhone(tel);
    const found = (await this.doc()).orders.find((o) => Number(o.id) === id && o.customer?.phone === tel);
    if (!found) fail('لم نجد طلباً بهذا الرقم وهذا الهاتف.', 404);
    return Object.fromEntries(Object.entries(found).filter(([k]) => PUBLIC_FIELDS.includes(k)));
  }
}
