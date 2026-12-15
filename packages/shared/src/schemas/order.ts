import { fail } from '../errors.js';
import { MAX_LINES, MAX_QTY, ORDER_STATUSES, type NewOrderInput, type OrderStatus } from '../orders.js';
import { isGovernorate } from '../checkout.js';
import { normalizeIraqiPhone } from '../phone.js';
import { arrayDoc, asRecord, cleaned, doc, int, isRecord, str, textDoc } from './fields.js';

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

const governorate = (value: unknown): string => {
  const name = str(value, 40, true, 'المحافظة');
  if (!isGovernorate(name)) fail('المحافظة غير معروفة. اختر محافظة من القائمة.');
  return name;
};

/** كل حقل بنوعه وطوله، ولا يُخزَّن شيء كما وصل. الأسعار لا تُقبل من المتصفح إطلاقاً. */
export function cleanOrderInput(input: unknown): NewOrderInput {
  const b = asRecord(input);
  const c = asRecord(b.customer);
  const d = asRecord(b.delivery);
  const name = str(c.name, 80, true, 'اسم المستلم');
  if ([...name].length < 2) fail('يرجى إدخال الاسم الكامل للمستلم.');
  const phone = normalizeIraqiPhone(c.phone);
  if (!phone) fail('رقم الهاتف غير صحيح (مثال: 07701234567).');
  const email = str(c.email, 120);
  if (email && !EMAIL.test(email)) fail('صيغة البريد الإلكتروني غير صحيحة.');
  const delivery: NewOrderInput['delivery'] = {
    governorate: governorate(d.governorate),
    district: str(d.district, 80, true, 'المدينة أو القضاء'),
    neighborhood: str(d.neighborhood, 120, false, 'الحي'),
    landmark: str(d.landmark, 200, true, 'أقرب نقطة دالة'),
  };
  const details = str(d.details, 300);
  if (details) delivery.details = details;
  const notes = str(d.notes, 500);
  if (notes) delivery.notes = notes;
  // الدفع عند الاستلام وحده مفعّل: طلب مصنَّف «بطاقة» أو «زين كاش» بلا دفع فعلي قد يُشحن على أنه مدفوع
  const payment = b.payment == null || b.payment === '' ? 'cod' : String(b.payment);
  if (payment !== 'cod') fail('طريقة الدفع غير مدعومة.');
  const rawLines = Array.isArray(b.lines) ? b.lines : [];
  if (!rawLines.length || rawLines.length > MAX_LINES) fail('السلة فارغة أو تحتوي قطعاً أكثر من المسموح.');
  const lines = rawLines.map((l) => {
    if (!isRecord(l)) fail('بيانات السلة غير صالحة.');
    const raw = asRecord(l.options);
    const options: { metal?: string; size?: string } = {};
    const metal = str(raw.metal, 80);
    if (metal) options.metal = metal;
    const size = str(raw.size, 80);
    if (size) options.size = size;
    return {
      productId: str(l.productId, 64),
      qty: int(l.qty ?? 1, 1, MAX_QTY, 'الكمية'),
      ...(Object.keys(options).length ? { options } : {}),
    };
  });
  const couponCode = str(b.couponCode, 24).toUpperCase();
  return {
    customer: { name, phone, ...(email ? { email } : {}) },
    delivery,
    payment: 'cod',
    lines,
    ...(couponCode ? { couponCode } : {}),
  };
}

export const orderInputSchema = cleaned(
  {
    customer: doc({
      type: 'object',
      required: ['name', 'phone'],
      properties: { name: { type: 'string', maxLength: 80 }, phone: { type: 'string' }, email: { type: 'string', maxLength: 120 } },
    }),
    delivery: doc({
      type: 'object',
      required: ['governorate', 'district', 'landmark'],
      properties: {
        governorate: { type: 'string', maxLength: 40 },
        district: { type: 'string', maxLength: 80 },
        neighborhood: { type: 'string', maxLength: 120 },
        landmark: { type: 'string', maxLength: 200 },
        details: { type: 'string', maxLength: 300 },
        notes: { type: 'string', maxLength: 500 },
      },
    }),
    payment: doc({ type: 'string', enum: ['cod'] }),
    lines: arrayDoc(
      {
        type: 'object',
        required: ['productId'],
        properties: {
          productId: { type: 'string' },
          qty: { type: 'integer', minimum: 1, maximum: MAX_QTY },
          options: { type: 'object', properties: { metal: { type: 'string' }, size: { type: 'string' } } },
        },
      },
      MAX_LINES,
    ),
    couponCode: textDoc(24),
  },
  cleanOrderInput,
);

export const trackOrderSchema = cleaned({ id: textDoc(12), phone: textDoc(20) }, (raw) => {
  const digits = String(raw.id ?? '').replace(/\D/g, '');
  const id = digits.length <= 12 ? Number(digits) : 0;
  const phone = normalizeIraqiPhone(raw.phone);
  if (!id || !phone) fail('يرجى إدخال رقم الطلب ورقم الهاتف المستخدم فيه.');
  return { id, phone };
});

export const orderStatusSchema = cleaned({ status: doc({ type: 'string', enum: [...ORDER_STATUSES] }) }, (raw) => {
  if (!(ORDER_STATUSES as readonly unknown[]).includes(raw.status)) fail('حالة الطلب غير معروفة.');
  return { status: raw.status as OrderStatus };
});

export const couponCheckSchema = cleaned({ code: textDoc(24) }, (raw) => ({ code: str(raw.code, 24).toUpperCase() }));
