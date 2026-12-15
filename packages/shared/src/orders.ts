export const ORDER_STATUSES = ['pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled', 'returned'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** الحالتان اللتان تعيدان الكمية المحجوزة إلى المخزون. */
export const RELEASED_STATUSES: readonly OrderStatus[] = ['cancelled', 'returned'];
export const releasesStock = (s: OrderStatus) => RELEASED_STATUSES.includes(s);

/** مجموع القطع في الطلب الواحد. */
export const MAX_PIECES = 50;
/** أسطر الطلب الواحد. */
export const MAX_LINES = 30;
/** أقصى كمية للقطعة الواحدة في السطر. */
export const MAX_QTY = 10;
/** طلبات جديدة لم يؤكدها المتجر بعد لنفس الهاتف خلال يوم — يمنع حجز المخزون بطلبات وهمية. */
export const MAX_OPEN_PER_PHONE = 3;
/** أول رقم طلب في المتجر. */
export const FIRST_ORDER_ID = 1055;

export const orderStatusLabels: Record<OrderStatus, string> = {
  pending: 'قيد المراجعة',
  confirmed: 'مؤكد',
  preparing: 'قيد التجهيز',
  shipped: 'جارٍ الشحن',
  delivered: 'تم التسليم',
  cancelled: 'ملغى',
  returned: 'مُرتجع',
};

/**
 * ما يراه الزبون (طلباتي، التتبع، صفحة نجاح الطلب). الدفع عند الاستلام بلا دفعة مسبقة، فالطلب المرسل «بانتظار التأكيد»
 * حتى يتصل به مسؤول الطلبات أو يراسله على واتساب ويؤكده (يقلل الطلبات الوهمية)، ثم تتقدم الحالة حتى التسليم.
 * لوحة الإدارة تبقى على orderStatusLabels.
 */
export const customerStatusLabels: Record<OrderStatus, string> = {
  pending: 'بانتظار تأكيد الطلب',
  confirmed: 'تم تأكيد الطلب',
  preparing: 'قيد التجهيز',
  shipped: 'مع مندوب التوصيل',
  delivered: 'تم التسليم',
  cancelled: 'ملغى',
  returned: 'مُرتجع',
};

/** الدفع عند الاستلام وحده مفعّل؛ البقية معروضة في الواجهة «قريباً». */
export type PaymentMethod = 'cod' | 'zaincash' | 'card';

export const paymentLabels: Record<PaymentMethod, string> = {
  cod: 'الدفع عند الاستلام',
  zaincash: 'زين كاش',
  card: 'بطاقة مصرفية',
};

export interface OrderLine {
  productId: string;
  name: string;
  sku: string;
  image: string;
  qty: number;
  price: number;
  options?: { metal?: string; size?: string };
}

export interface Order {
  id: number;
  createdAt: string;
  updatedAt?: string;
  status: OrderStatus;
  customer: { name: string; phone: string; email?: string };
  delivery: { governorate: string; district: string; neighborhood: string; landmark: string; details?: string; notes?: string };
  payment: PaymentMethod;
  lines: OrderLine[];
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  couponCode?: string;
}

/** ما يعيده تتبع الطلب: الحالة والقطع والمبالغ، بلا اسم الزبون ولا عنوانه (لا تخرج لمن يعرف الهاتف ورقم الطلب). */
export type TrackedOrder = Omit<Order, 'customer' | 'delivery'>;

/** ما يرسله المتجر للخادم؛ الأسعار والمجاميع يحسبها الخادم من الكتالوج (لا يُوثق بأسعار المتصفح). */
export interface NewOrderInput {
  customer: Order['customer'];
  delivery: Order['delivery'];
  payment: PaymentMethod;
  lines: Array<Pick<OrderLine, 'productId' | 'qty' | 'options'>>;
  couponCode?: string;
}

export interface ShippingRules {
  shippingFee: number;
  freeShippingThreshold: number;
  /** أجور خاصة بمحافظات؛ الغائب = shippingFee */
  governorateFees?: Record<string, number>;
}

/** أجور التوصيل لمحافظة (قبل شرط التوصيل المجاني). */
export const shippingFeeFor = (rules: ShippingRules, governorate?: string): number =>
  (governorate ? rules.governorateFees?.[governorate] : undefined) ?? rules.shippingFee;

/** الخصم والتوصيل والإجمالي — الحساب نفسه في السلة (للعرض) وفي الخادم (المعتمد). */
export function orderTotals(subtotal: number, couponPercent: number, rules: ShippingRules, governorate?: string) {
  const discount = couponPercent > 0 ? Math.round((subtotal * couponPercent) / 100) : 0;
  const afterDiscount = subtotal - discount;
  const hasFree = rules.freeShippingThreshold > 0;
  const shipping = hasFree && afterDiscount >= rules.freeShippingThreshold ? 0 : shippingFeeFor(rules, governorate);
  return { discount, afterDiscount, shipping, total: afterDiscount + shipping };
}
