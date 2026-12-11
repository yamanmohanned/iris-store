/**
 * حسابات لوحة المالك من بيانات المتجر الفعلية فقط (الطلبات والكتالوج) — لا أرقام ثابتة ولا تقديرية.
 * دوال خالصة بلا اعتماديات حتى يختبرها scripts/qa/unit.test.mjs مباشرة.
 *
 * ما لا يُسجَّل في المتجر لا يُحسب هنا عمداً: تكلفة البضاعة والربح، المصاريف، الموردون والمشتريات، الزوار ونسبة التحويل،
 * وقناة البيع (الطلب يأتي دائماً من الموقع). لا يظهر له رقم حتى يُسجَّل مصدره.
 */

export interface OrderLike {
  id: number;
  createdAt: string;
  status: string;
  customer: { name: string; phone: string };
  delivery: { governorate: string };
  payment: string;
  lines: Array<{ productId: string; name: string; qty: number; price: number }>;
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  couponCode?: string;
}

export interface ProductLike {
  id: string;
  name: string;
  shortName: string;
  category: string;
  price: number;
  stock: number;
  hidden?: boolean;
}

export interface CategoryLike {
  slug: string;
  name: string;
}

/** مخزون قليل: من 1 إلى هذا العدد. */
export const LOW_STOCK = 3;

/** الطلب يُحتسب في المبيعات ما لم يُلغَ أو يُرجَع. */
export const isCounted = (o: OrderLike): boolean => o.status !== 'cancelled' && o.status !== 'returned';

const DAY = 86_400_000;

/** مفتاح اليوم بتوقيت الجهاز: 2026-11-06 */
export function dayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export interface Period {
  /** عدد الأيام (آخر N يوماً شاملاً اليوم)، أو null = كل الفترة */
  days: number | null;
  from: number | null;
  to: number;
}

export function periodOf(days: number | null, now: Date = new Date()): Period {
  const end = startOfDay(now).getTime() + DAY; // نهاية اليوم الحالي (حصرية)
  return { days, from: days == null ? null : end - days * DAY, to: end };
}

/** الفترة السابقة بالطول نفسه (للمقارنة)؛ null إن كانت الفترة «الكل». */
export function previousPeriod(p: Period): Period | null {
  if (p.days == null || p.from == null) return null;
  return { days: p.days, from: p.from - p.days * DAY, to: p.from };
}

export function inPeriod(orders: OrderLike[], p: Period): OrderLike[] {
  return orders.filter((o) => {
    const t = Date.parse(o.createdAt);
    return Number.isFinite(t) && (p.from == null || t >= p.from) && t < p.to;
  });
}

export interface Summary {
  /** كل الطلبات في الفترة (بما فيها الملغاة) */
  all: number;
  /** الطلبات المحتسبة (غير ملغاة ولا مُرجعة) */
  orders: number;
  /** إجمالي المبالغ للطلبات المحتسبة (شامل التوصيل وبعد الخصم) */
  revenue: number;
  /** مبيعات القطع بعد الخصم وبدون التوصيل */
  productSales: number;
  shipping: number;
  discounts: number;
  pieces: number;
  /** متوسط قيمة الطلب المحتسب (0 إن لم توجد طلبات) */
  avgOrder: number;
  pending: number;
  delivered: number;
  /** المبلغ المُحصّل: الدفع عند الاستلام يُحصَّل عند التسليم */
  deliveredRevenue: number;
  cancelled: number;
  returned: number;
  /** نسبة الملغاة من كل الطلبات (0..1) */
  cancelRate: number;
  /** نسبة المرتجعة من الطلبات المسلّمة والمرتجعة (0..1) */
  returnRate: number;
}

export function summarize(orders: OrderLike[]): Summary {
  const s: Summary = {
    all: orders.length,
    orders: 0,
    revenue: 0,
    productSales: 0,
    shipping: 0,
    discounts: 0,
    pieces: 0,
    avgOrder: 0,
    pending: 0,
    delivered: 0,
    deliveredRevenue: 0,
    cancelled: 0,
    returned: 0,
    cancelRate: 0,
    returnRate: 0,
  };
  for (const o of orders) {
    if (o.status === 'pending') s.pending++;
    if (o.status === 'delivered') {
      s.delivered++;
      s.deliveredRevenue += o.total;
    }
    if (o.status === 'cancelled') s.cancelled++;
    if (o.status === 'returned') s.returned++;
    if (!isCounted(o)) continue;
    s.orders++;
    s.revenue += o.total;
    s.productSales += o.subtotal - o.discount;
    s.shipping += o.shipping;
    s.discounts += o.discount;
    s.pieces += o.lines.reduce((n, l) => n + l.qty, 0);
  }
  s.avgOrder = s.orders ? s.revenue / s.orders : 0;
  s.cancelRate = s.all ? s.cancelled / s.all : 0;
  const shipped = s.delivered + s.returned;
  s.returnRate = shipped ? s.returned / shipped : 0;
  return s;
}

/** نسبة التغيّر بين فترتين، أو null إن لم تكن للمقارنة قاعدة (الفترة السابقة صفر). */
export function change(now: number, before: number): number | null {
  return before > 0 ? (now - before) / before : null;
}

export interface DayPoint {
  key: string;
  date: Date;
  orders: number;
  revenue: number;
}

/** سلسلة يومية لآخر `days` يوماً (الأيام الخالية بصفر) من الطلبات المحتسبة. */
export function dailySeries(orders: OrderLike[], days: number, now: Date = new Date()): DayPoint[] {
  const today = startOfDay(now);
  const points: DayPoint[] = [];
  const index = new Map<string, DayPoint>();
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const p = { key: dayKey(date), date, orders: 0, revenue: 0 };
    points.push(p);
    index.set(p.key, p);
  }
  for (const o of orders) {
    if (!isCounted(o)) continue;
    const p = index.get(dayKey(new Date(o.createdAt)));
    if (p) {
      p.orders++;
      p.revenue += o.total;
    }
  }
  return points;
}

export interface RankRow {
  key: string;
  label: string;
  orders: number;
  qty: number;
  revenue: number;
}

/** أكثر المنتجات مبيعاً (بالقطع ثم بالمبلغ) من الطلبات المحتسبة. إيراد المنتج = سعر القطعة × الكمية قبل الخصم. */
export function topProducts(orders: OrderLike[], limit = 8): RankRow[] {
  const map = new Map<string, RankRow>();
  for (const o of orders) {
    if (!isCounted(o)) continue;
    for (const l of o.lines) {
      const r = map.get(l.productId) ?? { key: l.productId, label: l.name, orders: 0, qty: 0, revenue: 0 };
      r.orders++;
      r.qty += l.qty;
      r.revenue += l.price * l.qty;
      map.set(l.productId, r);
    }
  }
  return [...map.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, limit);
}

/** المبيعات حسب القسم (قسم المنتج الحالي؛ المنتج المحذوف يُجمع في «منتجات محذوفة»). */
export function byCategory(orders: OrderLike[], products: ProductLike[], categories: CategoryLike[]): RankRow[] {
  const cat = new Map(products.map((p) => [p.id, p.category]));
  const name = new Map(categories.map((c) => [c.slug, c.name]));
  const map = new Map<string, RankRow>();
  for (const o of orders) {
    if (!isCounted(o)) continue;
    for (const l of o.lines) {
      const slug = cat.get(l.productId);
      const key = slug ?? '__deleted';
      const label = slug ? (name.get(slug) ?? slug) : 'منتجات محذوفة';
      const r = map.get(key) ?? { key, label, orders: 0, qty: 0, revenue: 0 };
      r.orders++;
      r.qty += l.qty;
      r.revenue += l.price * l.qty;
      map.set(key, r);
    }
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue);
}

/** عدد الطلبات المحتسبة ومبالغها حسب مفتاح (المحافظة، طريقة الدفع…). */
export function groupBy(orders: OrderLike[], key: (o: OrderLike) => string | undefined, limit = 10): RankRow[] {
  const map = new Map<string, RankRow>();
  for (const o of orders) {
    if (!isCounted(o)) continue;
    const k = (key(o) ?? '').trim() || 'غير محدد';
    const r = map.get(k) ?? { key: k, label: k, orders: 0, qty: 0, revenue: 0 };
    r.orders++;
    r.qty += o.lines.reduce((n, l) => n + l.qty, 0);
    r.revenue += o.total;
    map.set(k, r);
  }
  return [...map.values()].sort((a, b) => b.orders - a.orders || b.revenue - a.revenue).slice(0, limit);
}

export interface CouponRow {
  code: string;
  orders: number;
  discount: number;
}

export function couponUsage(orders: OrderLike[]): CouponRow[] {
  const map = new Map<string, CouponRow>();
  for (const o of orders) {
    if (!isCounted(o) || !o.couponCode) continue;
    const r = map.get(o.couponCode) ?? { code: o.couponCode, orders: 0, discount: 0 };
    r.orders++;
    r.discount += o.discount;
    map.set(o.couponCode, r);
  }
  return [...map.values()].sort((a, b) => b.orders - a.orders);
}

export function statusCounts(orders: OrderLike[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const o of orders) out[o.status] = (out[o.status] ?? 0) + 1;
  return out;
}

export interface CustomerRow {
  phone: string;
  name: string;
  orders: number;
  cancelled: number;
  spent: number;
  pieces: number;
  firstAt: string;
  lastAt: string;
  governorate: string;
}

/** الزبائن مجمّعين برقم الهاتف من الطلبات (لا توجد حسابات زبائن على الخادم). الاسم والمحافظة من أحدث طلب. */
export function customersFrom(orders: OrderLike[]): CustomerRow[] {
  const map = new Map<string, CustomerRow>();
  const newestFirst = [...orders].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  for (const o of newestFirst) {
    const key = o.customer.phone;
    let r = map.get(key);
    if (!r) {
      r = {
        phone: key,
        name: o.customer.name,
        orders: 0,
        cancelled: 0,
        spent: 0,
        pieces: 0,
        firstAt: o.createdAt,
        lastAt: o.createdAt,
        governorate: o.delivery.governorate,
      };
      map.set(key, r);
    }
    r.firstAt = o.createdAt; // الأقدم يأتي أخيراً في الترتيب
    if (o.status === 'cancelled') r.cancelled++;
    if (!isCounted(o)) continue;
    r.orders++;
    r.spent += o.total;
    r.pieces += o.lines.reduce((n, l) => n + l.qty, 0);
  }
  return [...map.values()].sort((a, b) => b.spent - a.spent || Date.parse(b.lastAt) - Date.parse(a.lastAt));
}

export interface StockSummary {
  products: number;
  visible: number;
  hidden: number;
  out: number;
  low: number;
  /** مجموع القطع المتوفرة */
  pieces: number;
  /** قيمة المخزون بسعر البيع الحالي (ليست تكلفة) */
  valueAtPrice: number;
}

export function stockSummary(products: ProductLike[]): StockSummary {
  const s: StockSummary = { products: products.length, visible: 0, hidden: 0, out: 0, low: 0, pieces: 0, valueAtPrice: 0 };
  for (const p of products) {
    if (p.hidden) s.hidden++;
    else s.visible++;
    const stock = Math.max(0, p.stock);
    if (stock === 0) s.out++;
    else if (stock <= LOW_STOCK) s.low++;
    s.pieces += stock;
    s.valueAtPrice += stock * p.price;
  }
  return s;
}
