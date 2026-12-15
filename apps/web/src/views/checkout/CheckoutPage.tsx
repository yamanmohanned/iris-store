'use client';

import { formatNumber, GOVERNORATES, isValidIraqiPhone, piecesCount, shippingFeeFor } from '@iris/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/common/Icon';
import { Redirect } from '@/components/common/Redirect';
import { MobileTopBar } from '@/components/mobile/MobileTopBar';
import { useCatalog } from '@/data/catalog';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/cn';
import { useCart } from '@/state/cart';
import { useCheckout, type CheckoutDraft } from '@/state/checkout';
import { useOrders } from '@/state/orders';
import { useToast } from '@/state/toast';

/** الدفع عند الاستلام: صفحة واحدة بدل أربع خطوات؛ الملخص بجانب النموذج (ديسكتوب) أو قبل زر التأكيد (هاتف). */

type FieldKey = 'name' | 'phone' | 'email' | 'district' | 'landmark' | 'terms';

/** ترتيب الحقول في الصفحة: أول خطأ فيها يُنقل إليه التركيز عند الإرسال. */
const FIELD_ORDER: FieldKey[] = ['name', 'phone', 'email', 'district', 'landmark', 'terms'];
const FIELD_ID: Record<FieldKey, string> = {
  name: 'full-name',
  phone: 'phone-number',
  email: 'email-address',
  district: 'district-field',
  landmark: 'landmark-field',
  terms: 'accept-terms',
};

type Errors = Partial<Record<FieldKey, string>>;

/** رسالة الخطأ لحقل واحد، أو سلسلة فارغة إن كان صحيحاً. */
function problemWith(key: FieldKey, d: CheckoutDraft): string {
  switch (key) {
    case 'name':
      return d.contact.name.trim().length < 3 ? 'يرجى إدخال الاسم الكامل للمستلمة.' : '';
    case 'phone':
      return isValidIraqiPhone(d.contact.phone) ? '' : 'يرجى إدخال رقم هاتف عراقي صحيح (مثال: 0770 123 4567).';
    case 'email':
      return d.contact.email.trim() && !/^\S+@\S+\.\S+$/.test(d.contact.email.trim()) ? 'صيغة البريد الإلكتروني غير صحيحة.' : '';
    case 'district':
      return d.delivery.district.trim() ? '' : 'يرجى إدخال المدينة أو القضاء.';
    case 'landmark':
      return d.delivery.landmark.trim() ? '' : 'يرجى كتابة نقطة دالة واضحة لتسهيل وصول المندوب (مثال: قرب جامع أو مدرسة معروفة).';
    case 'terms':
      return d.acceptTerms ? '' : 'يرجى الموافقة على سياسة الشحن والاستبدال لإتمام الطلب.';
  }
}

const inputCls =
  'w-full h-12 rounded-lg bg-surface-container-lowest px-4 font-body-md text-body-md text-warm-ink shadow-sm outline-hidden transition-all placeholder:text-muted-rosewood/50 focus:bg-white focus:ring-2 focus:ring-imperial-burgundy/25';
const invalidCls = 'bg-semantic-error-bg ring-2 ring-semantic-error/40';

function Field({
  label,
  required,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
  htmlFor: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="flex items-center justify-between font-label-lg text-label-lg text-warm-ink">
        <span className="font-medium">{label}</span>
        {required ? (
          <span className="font-label-sm text-label-sm text-imperial-burgundy">مطلوب *</span>
        ) : (
          <span className="rounded-full bg-champagne-gold/20 px-2 py-0.5 font-label-sm text-label-sm text-antique-gold">اختياري</span>
        )}
      </label>
      {children}
      {error ? (
        <p
          id={`${htmlFor}-error`}
          role="alert"
          className="flex items-start gap-1.5 font-body-sm text-body-sm leading-tight text-semantic-error"
        >
          <Icon name="info" className="mt-0.5 shrink-0 text-[16px]" />
          <span>{error}</span>
        </p>
      ) : (
        hint && <p className="font-label-sm text-label-sm text-muted-rosewood">{hint}</p>
      )}
    </div>
  );
}

function SectionTitle({ n, title, note }: { n: number; title: string; note?: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-imperial-burgundy font-label-md text-label-md font-bold text-champagne-gold">
        {n}
      </span>
      <div className="flex flex-col gap-0.5">
        <h2 className="font-headline-md text-headline-md font-semibold tracking-tight text-wine-night">{title}</h2>
        {note && <p className="font-body-sm text-body-sm leading-relaxed text-muted-rosewood">{note}</p>}
      </div>
    </div>
  );
}

interface SectionProps {
  errors: Errors;
  /** يتحقق من الحقل عند مغادرته */
  onBlurCheck: (key: FieldKey) => void;
  /** بعد أي تعديل: يزيل الخطأ فور صحة القيمة */
  onEdited: (key: FieldKey, next: CheckoutDraft) => void;
}

function ContactSection({ errors, onBlurCheck, onEdited }: SectionProps) {
  const { draft, setContact } = useCheckout();
  const c = draft.contact;
  const edit = (patch: Partial<CheckoutDraft['contact']>, key: FieldKey) => {
    setContact(patch);
    onEdited(key, { ...draft, contact: { ...c, ...patch } });
  };
  return (
    <section className="flex flex-col gap-5" aria-labelledby="sec-contact">
      <div id="sec-contact">
        <SectionTitle n={1} title="بيانات الاتصال" note="نستخدم رقمكِ للتواصل بشأن تأكيد الطلب والتوصيل فقط." />
      </div>

      <Field label="الاسم الكامل" required htmlFor="full-name" error={errors.name}>
        <div className="relative w-full">
          <input
            id="full-name"
            name="full_name"
            autoComplete="name"
            value={c.name}
            onChange={(e) => edit({ name: e.target.value }, 'name')}
            onBlur={() => onBlurCheck('name')}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'full-name-error' : undefined}
            placeholder="الاسم الثلاثي للمستلمة"
            className={cn(inputCls, 'pl-11', errors.name && invalidCls)}
          />
          <Icon name="badge" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-muted-rosewood" />
        </div>
      </Field>

      <Field label="رقم الهاتف" required htmlFor="phone-number" error={errors.phone} hint="نتصل بكِ على هذا الرقم لتأكيد الطلب قبل التجهيز.">
        <div className="relative w-full">
          <input
            id="phone-number"
            name="phone_number"
            type="tel"
            inputMode="tel"
            dir="ltr"
            autoComplete="tel"
            value={c.phone}
            onChange={(e) => edit({ phone: e.target.value }, 'phone')}
            onBlur={() => onBlurCheck('phone')}
            aria-invalid={!!errors.phone}
            aria-describedby={errors.phone ? 'phone-number-error' : undefined}
            placeholder="0770 123 4567"
            className={cn(inputCls, 'pr-11 text-left', errors.phone && invalidCls)}
          />
          <Icon
            name="smartphone"
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[20px] text-muted-rosewood"
          />
        </div>
      </Field>

      <label className="flex cursor-pointer select-none items-start gap-3 rounded-xl bg-blush-surface/70 p-3.5 transition-colors">
        <input
          type="checkbox"
          checked={c.whatsapp}
          onChange={(e) => setContact({ whatsapp: e.target.checked })}
          className="mt-0.5 h-5 w-5 shrink-0 rounded-sm accent-imperial-burgundy"
        />
        <div className="flex flex-col text-right">
          <span className="font-label-md text-label-md font-semibold text-deep-oxblood">يمكنكم مراسلتي على واتساب بنفس الرقم</span>
          <span className="mt-0.5 font-body-sm text-body-sm text-muted-rosewood">لتأكيد الطلب وموعد التوصيل.</span>
        </div>
      </label>

      <Field label="البريد الإلكتروني" htmlFor="email-address" error={errors.email}>
        <div className="relative w-full">
          <input
            id="email-address"
            name="email_address"
            type="email"
            dir="ltr"
            autoComplete="email"
            value={c.email}
            onChange={(e) => edit({ email: e.target.value }, 'email')}
            onBlur={() => onBlurCheck('email')}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'email-address-error' : undefined}
            placeholder="name@example.com"
            className={cn(inputCls, 'pr-11 text-left', errors.email && invalidCls)}
          />
          <Icon name="mail" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[20px] text-muted-rosewood" />
        </div>
      </Field>
    </section>
  );
}

function DeliverySection({ errors, onBlurCheck, onEdited, shipping, free }: SectionProps & { shipping: number; free: boolean }) {
  const { draft, setDelivery } = useCheckout();
  const d = draft.delivery;
  const edit = (patch: Partial<CheckoutDraft['delivery']>, key?: FieldKey) => {
    setDelivery(patch);
    if (key) onEdited(key, { ...draft, delivery: { ...d, ...patch } });
  };
  const textField = (
    key: 'district' | 'neighborhood' | 'landmark' | 'details',
    props: { id: string; placeholder: string; icon: string; label: string; required?: boolean; check?: 'district' | 'landmark' },
  ) => {
    const error = props.check ? errors[props.check] : undefined;
    return (
      <Field label={props.label} required={props.required} htmlFor={props.id} error={error}>
        <div className="relative w-full">
          <input
            id={props.id}
            value={d[key]}
            onChange={(e) => edit({ [key]: e.target.value }, props.check)}
            onBlur={props.check ? () => onBlurCheck(props.check!) : undefined}
            placeholder={props.placeholder}
            aria-invalid={!!error}
            aria-describedby={error ? `${props.id}-error` : undefined}
            className={cn(inputCls, 'pl-11', error && invalidCls)}
          />
          <Icon
            name={error ? 'error' : props.icon}
            fill={!!error}
            className={cn(
              'pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px]',
              error ? 'text-semantic-error' : 'text-antique-gold/60',
            )}
          />
        </div>
      </Field>
    );
  };
  return (
    <section className="flex flex-col gap-5" aria-labelledby="sec-delivery">
      <div id="sec-delivery">
        <SectionTitle n={2} title="عنوان التوصيل" note="نوصل إلى جميع المحافظات خلال 1–4 أيام عمل." />
      </div>

      <div className="flex w-full flex-col gap-1.5">
        <label htmlFor="governorate-select" className="font-label-lg font-medium text-label-lg text-warm-ink">
          المحافظة
        </label>
        <div className="relative w-full">
          <select
            id="governorate-select"
            value={d.governorate}
            onChange={(e) => edit({ governorate: e.target.value })}
            className="h-12 w-full cursor-pointer appearance-none rounded-xl border-0 bg-surface-container-lowest px-4 pl-11 font-body-md text-body-md text-warm-ink shadow-[0_2px_8px_rgba(42,3,13,0.03)] focus:bg-blush-surface focus:outline-hidden"
          >
            {GOVERNORATES.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </select>
          <Icon
            name="expand_more"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-muted-rosewood"
          />
        </div>
        {/* لون محايد: اللون الأخضر يوحي بأن التوصيل مجاني */}
        <p className="flex items-center gap-1.5 font-label-md text-label-md text-on-surface-variant">
          <Icon name="local_shipping" className="text-[18px] text-antique-gold" />
          {free ? 'التوصيل مجاني لهذا الطلب' : `أجور التوصيل إلى ${d.governorate}: ${formatNumber(shipping)} د.ع`}
        </p>
      </div>

      {textField('district', {
        id: 'district-field',
        label: 'المدينة أو القضاء',
        required: true,
        placeholder: 'أدخلي القضاء أو المنطقة',
        icon: 'location_city',
        check: 'district',
      })}
      {textField('neighborhood', {
        id: 'neighborhood-field',
        label: 'الحي أو المنطقة',
        placeholder: 'رقم المحلة، الزقاق، أو الشارع الرئيسي',
        icon: 'signpost',
      })}
      {textField('landmark', {
        id: 'landmark-field',
        label: 'أقرب نقطة دالة',
        required: true,
        placeholder: 'مثال: قرب جامع أو مدرسة معروفة',
        icon: 'pin_drop',
        check: 'landmark',
      })}
      {textField('details', {
        id: 'building-details-field',
        label: 'تفاصيل إضافية للعنوان',
        placeholder: 'رقم المبنى، الطابق، أو الجناح',
        icon: 'home',
      })}

      <div className="flex w-full flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="delivery-notes" className="font-label-md text-label-md text-warm-ink">
            ملاحظات للتوصيل
          </label>
          <span className="font-label-sm text-label-sm text-muted-rosewood">اختياري</span>
        </div>
        <textarea
          id="delivery-notes"
          rows={3}
          value={d.notes}
          onChange={(e) => edit({ notes: e.target.value })}
          placeholder="مثال: يرجى الاتصال قبل الوصول، أو تغليف كهدية"
          className="w-full resize-none rounded-xl border-0 bg-surface-container-lowest p-3.5 font-body-md text-body-md text-warm-ink shadow-[0_2px_8px_rgba(42,3,13,0.03)] focus:bg-blush-surface focus:outline-hidden"
        />
      </div>
    </section>
  );
}

/** الدفع عند الاستلام وحده مفعّل (لا بوابة دفع إلكتروني): بطاقة معلومات بدل خطوة كاملة. */
function PaymentSection() {
  return (
    <section className="flex flex-col gap-4" aria-labelledby="sec-payment">
      <div id="sec-payment">
        <SectionTitle n={3} title="طريقة الدفع" />
      </div>
      <div className="flex items-start gap-3 rounded-xl bg-blush-surface p-space-md shadow-[0_6px_20px_rgba(78,24,37,0.08)] ring-2 ring-imperial-burgundy">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-deep-oxblood text-champagne-gold shadow-md">
          <Icon name="payments" className="text-[22px]" />
        </div>
        <div className="flex flex-col gap-1">
          <span className="font-label-md text-label-md font-bold text-wine-night">الدفع عند الاستلام</span>
          <span className="font-body-sm text-body-sm leading-relaxed text-on-surface-variant">
            ادفعي نقداً عند استلام الطلب بعد معاينة القطعة. قبل التجهيز نتصل بكِ أو نراسلكِ على واتساب لتأكيد الطلب.
          </span>
        </div>
      </div>
    </section>
  );
}

/** ملخص الطلب الحي: القطع باختياراتها، بيانات المستلمة والعنوان، والمبالغ بالدينار. */
function OrderSummary({ shipping, free, total }: { shipping: number; free: boolean; total: number }) {
  const cart = useCart();
  const { draft } = useCheckout();
  const lines = cart.items.filter((i) => i.available);
  const c = draft.contact;
  const d = draft.delivery;
  const address = [d.governorate, d.district, d.neighborhood].filter((x) => x.trim()).join(' — ');
  return (
    <div className="rounded-[20px] bg-surface-container-lowest p-6 shadow-[0_12px_40px_rgba(42,3,13,0.08)]">
      <div className="flex items-center justify-between pb-3">
        <div className="flex items-center gap-space-xs">
          <span className="text-[10px] text-royal-gold" aria-hidden="true">
            ◆
          </span>
          <h2 className="font-headline-md text-headline-md font-bold text-deep-oxblood">ملخص الطلب</h2>
        </div>
        <Link href="/cart" className="font-label-sm text-label-sm text-imperial-burgundy hover:underline">
          تعديل السلة
        </Link>
      </div>

      <div className="flex flex-col gap-3.5 border-y border-rose-mist/50 py-4">
        {lines.map((l) => {
          const details = [l.options?.metal && `اللون: ${l.options.metal}`, l.options?.size && `المقاس: ${l.options.size}`].filter(Boolean);
          return (
            <div key={l.key} className="flex items-center gap-3">
              <img
                src={l.product.image}
                alt=""
                className="h-16 w-16 shrink-0 rounded-xl object-cover shadow-[0_0_0_1px_rgba(201,162,75,0.35)]"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-label-md text-label-md font-semibold text-deep-oxblood">{l.product.shortName}</p>
                <p className="font-label-sm text-label-sm text-muted-rosewood">{[`رمز: ${l.product.sku}`, ...details].join(' · ')}</p>
                <p className="font-label-sm text-label-sm text-on-surface-variant">الكمية: {l.qty}</p>
              </div>
              <span className="whitespace-nowrap font-label-md text-label-md font-bold text-imperial-burgundy tabular-nums">
                {formatNumber(l.lineTotal)} د.ع
              </span>
            </div>
          );
        })}
      </div>

      <dl className="flex flex-col gap-2 border-b border-rose-mist/50 py-4 font-body-sm text-body-sm">
        <div className="flex items-start gap-2">
          <dt className="w-16 shrink-0 text-muted-rosewood">المستلمة</dt>
          <dd className="min-w-0 flex-1 text-warm-ink">
            {c.name.trim() || <span className="text-muted-rosewood">—</span>}
            {c.phone.trim() && (
              <span dir="ltr" className="block text-right tabular-nums text-on-surface-variant">
                {c.phone.trim()}
              </span>
            )}
          </dd>
        </div>
        <div className="flex items-start gap-2">
          <dt className="w-16 shrink-0 text-muted-rosewood">العنوان</dt>
          <dd className="min-w-0 flex-1 text-warm-ink">
            {address || <span className="text-muted-rosewood">—</span>}
            {d.landmark.trim() && <span className="block text-on-surface-variant">قرب: {d.landmark.trim()}</span>}
          </dd>
        </div>
        <div className="flex items-start gap-2">
          <dt className="w-16 shrink-0 text-muted-rosewood">الدفع</dt>
          <dd className="min-w-0 flex-1 text-warm-ink">عند الاستلام</dd>
        </div>
      </dl>

      <div className="flex flex-col gap-2 py-4 font-body-sm text-body-sm text-on-surface-variant">
        <div className="flex justify-between">
          <span>المجموع الفرعي ({piecesCount(cart.count)})</span>
          <span className="tabular-nums text-warm-ink">{formatNumber(cart.subtotal)} د.ع</span>
        </div>
        {cart.discount > 0 && (
          <div className="flex justify-between text-antique-gold">
            <span>خصم القسيمة ({cart.coupon?.code})</span>
            <span className="tabular-nums">-{formatNumber(cart.discount)} د.ع</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>التوصيل إلى {d.governorate}</span>
          <span className="tabular-nums text-warm-ink">{free ? 'مجاني' : `${formatNumber(shipping)} د.ع`}</span>
        </div>
      </div>

      <div className="flex items-baseline justify-between border-t border-rose-mist/50 pt-4">
        <div className="flex flex-col">
          <span className="font-headline-sm text-headline-sm font-bold text-deep-oxblood">المستحق عند الاستلام</span>
          <span className="font-label-sm text-label-sm text-muted-rosewood">شامل التوصيل</span>
        </div>
        <span className="whitespace-nowrap font-mono text-[1.5rem] font-bold text-imperial-burgundy tabular-nums">
          {formatNumber(total)} د.ع
        </span>
      </div>
    </div>
  );
}

function TermsBox({ error, onChange }: { error?: string; onChange: (next: boolean) => void }) {
  const { draft } = useCheckout();
  return (
    <section className="rounded-xl bg-surface-container-lowest/80 p-space-md shadow-sm">
      <label className="flex cursor-pointer select-none items-start gap-3">
        <input
          id="accept-terms"
          type="checkbox"
          checked={draft.acceptTerms}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={!!error}
          aria-describedby={error ? 'accept-terms-error' : undefined}
          className="mt-1 h-5 w-5 shrink-0 cursor-pointer rounded-sm accent-imperial-burgundy"
        />
        <span className="font-body-sm text-body-sm leading-relaxed text-warm-ink">
          أوافق على{' '}
          <Link href="/policies/shipping" className="font-medium text-imperial-burgundy underline decoration-royal-gold underline-offset-4">
            سياسة الشحن والاستبدال
          </Link>{' '}
          و
          <Link href="/policies/terms" className="font-medium text-imperial-burgundy underline decoration-royal-gold underline-offset-4">
            الشروط والأحكام
          </Link>
          .
        </span>
      </label>
      {error && (
        <p
          id="accept-terms-error"
          role="alert"
          className="mt-2 flex items-start gap-1.5 font-body-sm text-body-sm leading-tight text-semantic-error"
        >
          <Icon name="info" className="mt-0.5 shrink-0 text-[16px]" />
          <span>{error}</span>
        </p>
      )}
    </section>
  );
}

/* ───────────── الصفحة ───────────── */

export default function CheckoutPage() {
  const cart = useCart();
  const checkout = useCheckout();
  const { settings } = useCatalog();
  const orders = useOrders();
  const toast = useToast();
  const router = useRouter();
  const mobile = useIsMobile();
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const placed = useRef(false);
  const draft = checkout.draft;
  const active = cart.items.filter((i) => i.available);

  // الدفع الإلكتروني غير مفعّل: مسودة قديمة بطريقة أخرى تعود للدفع عند الاستلام
  const { setPayment, ready: draftReady } = checkout;
  useEffect(() => {
    if (draftReady && draft.payment !== 'cod') setPayment('cod');
  }, [draftReady, draft.payment, setPayment]);

  const { shipping, free, total } = useMemo(() => {
    const afterDiscount = cart.subtotal - cart.discount;
    const free = settings.freeShippingThreshold > 0 && afterDiscount >= settings.freeShippingThreshold;
    const shipping = free ? 0 : shippingFeeFor(settings, draft.delivery.governorate);
    return { shipping, free, total: afterDiscount + shipping };
  }, [cart.subtotal, cart.discount, settings, draft.delivery.governorate]);

  if (!cart.ready || !checkout.ready) return <div className="min-h-[60vh]" role="status" aria-label="جارٍ التحميل" />;
  if (active.length === 0) return placed.current ? null : <Redirect to="/cart" />;

  const setError = (key: FieldKey, message: string) =>
    setErrors((prev) => {
      if ((prev[key] ?? '') === message) return prev;
      const next = { ...prev };
      if (message) next[key] = message;
      else delete next[key];
      return next;
    });

  // عند مغادرة الحقل
  const onBlurCheck = (key: FieldKey) => setError(key, problemWith(key, draft));
  // بعد التعديل: الخطأ القائم يزول فور صحة القيمة (ولا يظهر خطأ جديد قبل مغادرة الحقل)
  const onEdited = (key: FieldKey, next: CheckoutDraft) => {
    if (errors[key] && !problemWith(key, next)) setError(key, '');
  };

  const focusFirstInvalid = (found: Errors) => {
    const first = FIELD_ORDER.find((k) => found[k]);
    if (!first) return;
    const el = document.getElementById(FIELD_ID[first]);
    if (!el) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
  };

  const submit = async () => {
    if (busy) return;
    const found: Errors = {};
    for (const key of FIELD_ORDER) {
      const message = problemWith(key, draft);
      if (message) found[key] = message;
    }
    setErrors(found);
    if (Object.keys(found).length) return focusFirstInvalid(found);
    setBusy(true);
    try {
      const order = await orders.placeOrder({
        customer: { name: draft.contact.name.trim(), phone: draft.contact.phone.trim(), email: draft.contact.email.trim() || undefined },
        delivery: { ...draft.delivery },
        payment: 'cod',
        lines: active.map((l) => ({ productId: l.product.id, qty: l.qty, options: l.options })),
        couponCode: cart.coupon?.code,
      });
      placed.current = true;
      cart.clear();
      cart.removeCoupon();
      checkout.setAcceptTerms(false);
      toast.show(`تم استلام طلبك #${order.id}`, 'verified');
      router.replace(`/order-success/${order.id}`);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'تعذر إرسال الطلب، حاول مجدداً.', 'error');
      setBusy(false);
    }
  };

  const sectionProps: SectionProps = { errors, onBlurCheck, onEdited };
  const onTerms = (value: boolean) => {
    checkout.setAcceptTerms(value);
    if (value) setError('terms', '');
  };

  const form = (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-8"
    >
      <ContactSection {...sectionProps} />
      <DeliverySection {...sectionProps} shipping={shipping} free={free} />
      <PaymentSection />
      {mobile && <OrderSummary shipping={shipping} free={free} total={total} />}
      <TermsBox error={errors.terms} onChange={onTerms} />
      {!mobile && (
        <button
          type="submit"
          disabled={busy}
          className="group relative flex h-14 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-imperial-burgundy px-6 font-label-lg text-label-lg font-semibold text-ivory-canvas shadow-[0_10px_24px_rgba(78,24,37,0.28)] transition-all hover:bg-burgundy-600 active:translate-y-px disabled:opacity-60"
        >
          <span className="pointer-events-none absolute inset-0 rounded-xl shadow-[inset_0_0_0_1px_rgba(201,162,75,0.4)]" />
          <Icon name="lock" className="text-[18px] text-champagne-gold" />
          <span>تأكيد الطلب · {formatNumber(total)} د.ع</span>
        </button>
      )}
      <p className="-mt-4 text-center font-label-sm text-label-sm leading-relaxed text-muted-rosewood">
        لن يُسحب منكِ أي مبلغ الآن. نتصل بكِ لتأكيد الطلب ثم تدفعين عند الاستلام.
      </p>
    </form>
  );

  if (mobile) {
    return (
      <div className="flex flex-col bg-ivory-canvas text-warm-ink selection:bg-rose-mist selection:text-wine-night">
        <MobileTopBar back onBack={() => router.push('/cart')} title="إتمام الطلب" end={false} heading />
        <main className="pb-safe relative flex min-h-screen w-full flex-col px-margin-mobile pt-[calc(5rem+env(safe-area-inset-top,0px))]">
          <div className="flex w-full flex-col pb-32">{form}</div>
        </main>
        <div className="pb-safe fixed bottom-0 left-0 right-0 z-40 bg-ivory-canvas/95 shadow-[0_-4px_24px_rgba(42,3,13,0.06)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-md items-center justify-between gap-4 px-margin-mobile py-3">
            <div className="flex flex-col text-right">
              <span className="font-label-sm text-label-sm text-muted-rosewood">المستحق عند الاستلام</span>
              <div className="flex items-baseline gap-1">
                <span className="font-headline-md text-headline-md font-bold tracking-tight text-imperial-burgundy tabular-nums">
                  {formatNumber(total)}
                </span>
                <span className="font-label-sm text-label-sm font-medium text-antique-gold">د.ع</span>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void submit()}
              className="relative flex h-12 max-w-[200px] flex-1 items-center justify-center gap-2 overflow-hidden rounded-xl bg-imperial-burgundy font-label-lg text-label-lg font-medium text-ivory-canvas shadow-[0_4px_16px_rgba(78,24,37,0.3)] transition-all hover:bg-burgundy-600 active:translate-y-px disabled:opacity-60"
            >
              <Icon name="lock" className="text-[18px] text-champagne-gold" />
              <span>تأكيد الطلب</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-[calc(100vh-20rem)] w-full">
      <div className="mx-auto w-full max-w-[1120px] px-6 py-10 lg:py-14">
        <nav aria-label="مسار التصفح" className="mb-6 flex items-center gap-space-xs text-muted-rosewood">
          <Link href="/" className="font-body-sm text-body-sm hover:text-imperial-burgundy">
            الرئيسية
          </Link>
          <Icon name="chevron_left" className="text-[14px] text-royal-gold/70" />
          <Link href="/cart" className="font-body-sm text-body-sm hover:text-imperial-burgundy">
            سلة التسوق
          </Link>
          <Icon name="chevron_left" className="text-[14px] text-royal-gold/70" />
          <span className="font-body-sm text-body-sm font-medium text-imperial-burgundy">إتمام الطلب</span>
        </nav>
        <h1 className="mb-8 font-display-lg text-headline-xl font-bold text-deep-oxblood">إتمام الطلب</h1>

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="rounded-[20px] bg-surface-container-lowest p-6 shadow-[0_8px_30px_rgba(42,3,13,0.06)] lg:col-span-7 lg:p-8">
            {form}
          </div>
          <aside className="sticky top-28 flex flex-col gap-5 lg:col-span-5">
            <OrderSummary shipping={shipping} free={free} total={total} />
            <div className="flex items-center gap-3 rounded-2xl bg-surface-container-low p-4 text-deep-oxblood">
              <Icon name="support_agent" className="text-[24px] text-royal-gold" />
              <div>
                <span className="block font-label-md text-label-md font-semibold">بحاجة إلى مساعدة في الطلب؟</span>
                <Link href="/contact" className="font-label-sm text-label-sm text-imperial-burgundy hover:underline">
                  تواصلي معنا
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
