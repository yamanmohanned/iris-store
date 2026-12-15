'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Redirect } from '@/components/common/Redirect';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/common/Icon';
import { MobileTopBar } from '@/components/mobile/MobileTopBar';
import { useCatalog } from '@/data/catalog';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/cn';
import { deliverableGovernorates, formatNumber, orderTotals, piecesCount, shippingFeeFor } from '@iris/shared';
import { useCart } from '@/state/cart';
import { isValidIraqiPhone, useCheckout, type CheckoutDraft } from '@/state/checkout';
import { useOrders, paymentLabels, type PaymentMethod } from '@/state/orders';
import { useToast } from '@/state/toast';
import { optionsText } from '@/views/store/product/productOptions';

/**
 * إتمام الطلب في صفحة واحدة (الدفع عند الاستلام لا يحتاج أربع خطوات):
 * بيانات الاتصال، العنوان، الدفع، ثم ملخص كامل فيه الاسم والهاتف والخيارات المختارة وموافقة غير مؤشَّرة مسبقاً.
 */

type FieldName = 'name' | 'phone' | 'email' | 'district' | 'landmark' | 'terms';

/** ترتيب الحقول في الصفحة: أول حقل غير صالح عند الإرسال يأخذ التركيز. */
const FIELD_ORDER: FieldName[] = ['name', 'phone', 'email', 'district', 'landmark', 'terms'];
const FIELD_IDS: Record<FieldName, string> = {
  name: 'full-name',
  phone: 'phone-number',
  email: 'email-address',
  district: 'district-field',
  landmark: 'landmark-field',
  terms: 'accept-terms',
};

/** رسالة الخطأ لحقل واحد، أو '' إن كان صالحاً. */
export function fieldProblem(field: FieldName, draft: CheckoutDraft): string {
  switch (field) {
    case 'name':
      return draft.contact.name.trim().length < 3 ? 'يرجى إدخال الاسم الكامل للمستلمة أو المستلم.' : '';
    case 'phone':
      return isValidIraqiPhone(draft.contact.phone) ? '' : 'يرجى إدخال رقم هاتف عراقي صحيح (مثال: 0770 123 4567).';
    case 'email':
      return draft.contact.email && !/^\S+@\S+\.\S+$/.test(draft.contact.email.trim()) ? 'صيغة البريد الإلكتروني غير صحيحة.' : '';
    case 'district':
      return draft.delivery.district.trim() ? '' : 'يرجى إدخال المدينة أو القضاء.';
    case 'landmark':
      return draft.delivery.landmark.trim() ? '' : 'يرجى كتابة نقطة دالة واضحة لتسهيل وصول المندوب (مثال: قرب جامع أو مدرسة معروفة).';
    case 'terms':
      return draft.acceptTerms ? '' : 'يرجى الموافقة على سياسة الشحن والاستبدال وشروط الاستخدام لإتمام الطلب.';
  }
}

/* ───────────── عناصر مشتركة ───────────── */

const inputCls =
  'w-full h-12 rounded-lg bg-surface-container-lowest px-4 font-body-md text-body-md text-warm-ink shadow-sm outline-hidden transition-all placeholder:text-muted-rosewood/50 focus:bg-white focus:ring-2 focus:ring-imperial-burgundy/25';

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
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-imperial-burgundy font-label-md text-label-md font-bold text-champagne-gold"
      >
        {n}
      </span>
      <div className="flex flex-col gap-0.5">
        <h2 className="font-headline-md text-headline-md font-semibold tracking-tight text-wine-night">{title}</h2>
        {note && <p className="font-body-sm text-body-sm leading-relaxed text-muted-rosewood">{note}</p>}
      </div>
    </div>
  );
}

/* ───────────── الأقسام ───────────── */

interface SectionProps {
  errors: Partial<Record<FieldName, string>>;
  onBlur: (f: FieldName) => void;
}

function ContactSection({ errors, onBlur }: SectionProps) {
  const { draft, setContact } = useCheckout();
  const c = draft.contact;
  return (
    <section className="flex flex-col gap-5" aria-labelledby="checkout-contact">
      <div id="checkout-contact">
        <SectionTitle n={1} title="بيانات الاتصال" note="نستخدم رقمكِ للتواصل بشأن تأكيد الطلب والتوصيل فقط." />
      </div>

      <Field label="الاسم الكامل" required htmlFor="full-name" error={errors.name}>
        <div className="relative w-full">
          <input
            id="full-name"
            name="full_name"
            autoComplete="name"
            value={c.name}
            onChange={(e) => setContact({ name: e.target.value })}
            onBlur={() => onBlur('name')}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'full-name-error' : undefined}
            placeholder="الاسم الثلاثي للمستلمة أو المستلم"
            className={cn(inputCls, errors.name && 'ring-2 ring-semantic-error/40')}
          />
          <Icon name="badge" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-muted-rosewood" />
        </div>
      </Field>

      <Field label="رقم الهاتف" required htmlFor="phone-number" error={errors.phone} hint="سيتصل بكِ فريقنا لتأكيد الطلب قبل تجهيزه.">
        <div className="relative w-full">
          <input
            id="phone-number"
            name="phone_number"
            type="tel"
            inputMode="tel"
            dir="ltr"
            autoComplete="tel"
            value={c.phone}
            onChange={(e) => setContact({ phone: e.target.value })}
            onBlur={() => onBlur('phone')}
            aria-invalid={!!errors.phone}
            aria-describedby={errors.phone ? 'phone-number-error' : undefined}
            placeholder="0770 123 4567"
            className={cn(inputCls, 'text-left', errors.phone && 'ring-2 ring-semantic-error/40')}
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
          <span className="font-label-md text-label-md font-semibold text-deep-oxblood">يمكنكِ مراسلتنا على واتساب بنفس الرقم</span>
          <span className="mt-0.5 font-body-sm text-body-sm text-muted-rosewood">لتأكيد الطلب وموعد التوصيل.</span>
        </div>
      </label>

      <Field label="البريد الإلكتروني" htmlFor="email-address" error={errors.email}>
        <div className="relative w-full">
          <input
            id="email-address"
            name="email_address"
            type="email"
            autoComplete="email"
            value={c.email}
            onChange={(e) => setContact({ email: e.target.value })}
            onBlur={() => onBlur('email')}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'email-address-error' : undefined}
            placeholder="name@example.com"
            className={cn(inputCls, errors.email && 'ring-2 ring-semantic-error/40')}
          />
          <Icon name="mail" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-muted-rosewood" />
        </div>
      </Field>
    </section>
  );
}

function DeliverySection({ errors, onBlur, fee, free }: SectionProps & { fee: number; free: boolean }) {
  const { draft, setDelivery } = useCheckout();
  const { settings } = useCatalog();
  const d = draft.delivery;
  const zones = deliverableGovernorates(settings);
  const field = (
    key: 'district' | 'neighborhood' | 'landmark' | 'details',
    props: { id: string; placeholder: string; icon: string; label: string; required?: boolean; error?: string; blur?: FieldName },
  ) => (
    <Field label={props.label} required={props.required} htmlFor={props.id} error={props.error}>
      <div className="relative w-full">
        <input
          id={props.id}
          value={d[key]}
          onChange={(e) => setDelivery({ [key]: e.target.value })}
          onBlur={() => props.blur && onBlur(props.blur)}
          placeholder={props.placeholder}
          aria-invalid={!!props.error}
          aria-describedby={props.error ? `${props.id}-error` : undefined}
          className={cn(inputCls, 'pl-11', props.error && 'bg-semantic-error-bg text-semantic-error ring-2 ring-semantic-error/40')}
        />
        <Icon
          name={props.error ? 'error' : props.icon}
          fill={!!props.error}
          className={cn(
            'pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px]',
            props.error ? 'text-semantic-error' : 'text-antique-gold/60',
          )}
        />
      </div>
    </Field>
  );
  return (
    <section className="flex flex-col gap-4" aria-labelledby="checkout-delivery">
      <div id="checkout-delivery">
        <SectionTitle n={2} title="عنوان التوصيل" note="نوصل إلى جميع المحافظات خلال 1–4 أيام عمل." />
      </div>

      <div className="flex w-full flex-col gap-1.5">
        <label htmlFor="governorate-select" className="font-label-md text-label-md text-warm-ink">
          المحافظة
        </label>
        <div className="relative w-full">
          <select
            id="governorate-select"
            value={d.governorate}
            onChange={(e) => setDelivery({ governorate: e.target.value })}
            className="h-12 w-full cursor-pointer appearance-none rounded-xl border-0 bg-surface-container-lowest px-4 pl-11 font-body-md text-body-md text-warm-ink shadow-[0_2px_8px_rgba(42,3,13,0.03)] focus:bg-blush-surface focus:outline-hidden"
          >
            {zones.map((g) => (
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
        <p className="flex items-center gap-1.5 font-label-md text-label-md text-muted-rosewood">
          <Icon name="local_shipping" className="text-[18px] text-antique-gold" />
          {free ? 'التوصيل مجاني لهذا الطلب' : `رسوم التوصيل إلى ${d.governorate}: ${formatNumber(fee)} د.ع`}
        </p>
      </div>

      {field('district', {
        id: 'district-field',
        label: 'المدينة أو القضاء',
        required: true,
        placeholder: 'أدخل القضاء أو المنطقة',
        icon: 'location_city',
        error: errors.district,
        blur: 'district',
      })}
      {field('neighborhood', {
        id: 'neighborhood-field',
        label: 'الحي أو المنطقة',
        placeholder: 'رقم المحلة، الزقاق، أو الشارع الرئيسي',
        icon: 'signpost',
      })}
      {field('landmark', {
        id: 'landmark-field',
        label: 'أقرب نقطة دالة',
        required: true,
        placeholder: 'مثال: قرب جامع أو مدرسة معروفة',
        icon: 'pin_drop',
        error: errors.landmark,
        blur: 'landmark',
      })}
      {field('details', {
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
          onChange={(e) => setDelivery({ notes: e.target.value })}
          placeholder="مثال: يرجى الاتصال قبل الوصول، أو تغليف كهدية"
          className="w-full resize-none rounded-xl border-0 bg-surface-container-lowest p-3.5 font-body-md text-body-md text-warm-ink shadow-[0_2px_8px_rgba(42,3,13,0.03)] focus:bg-blush-surface focus:outline-hidden"
        />
      </div>
    </section>
  );
}

const PAYMENT_OPTIONS: Array<{ id: PaymentMethod; title: string; note: string; icon: string; badge?: string; soon?: boolean }> = [
  { id: 'cod', title: 'الدفع عند الاستلام', note: 'ادفعي نقداً عند استلام الطلب بعد معاينة القطعة.', icon: 'payments', badge: 'متاح' },
  // لا توجد بوابة دفع إلكتروني مربوطة بعد — الخياران يظهران «قريباً» بدل وعد بتحويل لا يحدث
  { id: 'zaincash', title: 'زين كاش', note: 'الدفع عبر المحفظة الإلكترونية — قريباً.', icon: 'account_balance_wallet', soon: true },
  { id: 'card', title: 'بطاقة مصرفية', note: 'فيزا وماستركارد — قريباً.', icon: 'credit_card', soon: true },
];

function PaymentSection() {
  const { draft, setPayment } = useCheckout();
  return (
    <section className="flex flex-col gap-4" aria-labelledby="checkout-payment">
      <div id="checkout-payment">
        <SectionTitle n={3} title="طريقة الدفع" note="حالياً الدفع نقداً عند الاستلام في جميع المحافظات." />
      </div>
      <div role="radiogroup" aria-label="طريقة الدفع" className="flex flex-col gap-3">
        {PAYMENT_OPTIONS.map((o) => {
          const on = draft.payment === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={o.soon}
              onClick={() => !o.soon && setPayment(o.id)}
              className={cn(
                'relative flex w-full flex-col gap-2 overflow-hidden rounded-xl p-space-md text-right shadow-sm transition-all',
                on ? 'bg-blush-surface shadow-[0_6px_20px_rgba(78,24,37,0.12)] ring-2 ring-imperial-burgundy' : 'bg-surface-container-low',
                o.soon ? 'cursor-not-allowed opacity-60' : !on && 'hover:bg-blush-surface/60',
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-deep-oxblood text-champagne-gold shadow-md">
                    <Icon name={o.icon} className="text-[22px]" />
                  </div>
                  <span className="font-label-md text-label-md font-bold text-wine-night">{o.title}</span>
                </div>
                <div className="flex items-center gap-2">
                  {(o.badge || o.soon) && (
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 font-label-sm text-label-sm font-semibold',
                        o.soon ? 'bg-surface-container-high text-muted-rosewood' : 'bg-blush-surface text-imperial-burgundy',
                      )}
                    >
                      {o.soon ? 'قريباً' : o.badge}
                    </span>
                  )}
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex h-5 w-5 items-center justify-center rounded-full border-2',
                      on ? 'border-imperial-burgundy' : 'border-outline-variant',
                    )}
                  >
                    {on && <span className="h-2.5 w-2.5 rounded-full bg-imperial-burgundy" />}
                  </span>
                </div>
              </div>
              <p className="rounded-lg bg-surface-container-lowest/80 p-space-sm font-body-sm text-body-sm leading-relaxed text-on-surface-variant">
                {o.note}
              </p>
            </button>
          );
        })}
      </div>
      <p className="flex items-start gap-2 rounded-xl bg-parchment p-3 font-body-sm text-body-sm leading-relaxed text-warm-ink">
        <Icon name="call" className="mt-0.5 shrink-0 text-[18px] text-antique-gold" />
        <span>لا يُجهَّز الطلب قبل أن نتصل بكِ على الرقم أعلاه (أو نراسلكِ على واتساب) لتأكيده، ثم نحدد موعد التوصيل.</span>
      </p>
    </section>
  );
}

/** ملخص الطلب الكامل: المستلم والعنوان والقطع بخياراتها والأسعار بالدينار. */
function Summary({
  shipping,
  total,
  free,
  errors,
  onBlur,
}: {
  shipping: number;
  total: number;
  free: boolean;
  errors: SectionProps['errors'];
  onBlur: SectionProps['onBlur'];
}) {
  const { draft, setAcceptTerms } = useCheckout();
  const cart = useCart();
  const lines = cart.items.filter((i) => i.available);
  const c = draft.contact;
  const d = draft.delivery;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="checkout-review">
      <div id="checkout-review">
        <SectionTitle n={4} title="مراجعة الطلب" note="تأكدي من البيانات ثم اضغطي «إرسال الطلب»." />
      </div>

      <div className="rounded-xl bg-surface-container-low p-space-md shadow-sm">
        <dl className="flex flex-col gap-2.5 font-body-sm text-body-sm">
          <div className="flex items-start justify-between gap-3">
            <dt className="text-muted-rosewood">المستلم</dt>
            <dd className="font-label-md text-label-md font-semibold text-warm-ink">{c.name.trim() || '—'}</dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="text-muted-rosewood">الهاتف</dt>
            <dd dir="ltr" className="font-label-md text-label-md font-semibold tabular-nums text-warm-ink">
              {c.phone.trim() || '—'}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-muted-rosewood">العنوان</dt>
            <dd className="text-left font-label-md text-label-md font-semibold text-warm-ink">
              {d.governorate}
              {d.district ? ` — ${d.district}` : ''}
              {d.neighborhood ? `، ${d.neighborhood}` : ''}
              {d.landmark && <span className="block font-normal text-muted-rosewood">قرب: {d.landmark}</span>}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="text-muted-rosewood">الدفع</dt>
            <dd className="font-label-md text-label-md font-semibold text-warm-ink">{paymentLabels[draft.payment]}</dd>
          </div>
        </dl>
      </div>

      <div className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
        <div className="mb-3 flex items-center justify-between pb-1">
          <div className="flex items-center gap-2">
            <Icon name="inventory_2" className="text-[20px] text-imperial-burgundy" />
            <h3 className="font-headline-sm text-headline-sm font-medium text-wine-night">القطع</h3>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-surface-container px-2 py-0.5 font-label-sm text-label-sm text-muted-rosewood">
              {piecesCount(cart.count)}
            </span>
            <Link href="/cart" className="font-label-sm text-label-sm text-imperial-burgundy hover:underline">
              تعديل السلة
            </Link>
          </div>
        </div>
        <ul className="flex flex-col gap-3.5">
          {lines.map((l) => {
            const opts = optionsText(l.product.category, l.options);
            return (
              <li key={l.key} className="flex items-center gap-3">
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-surface-container">
                  <img className="h-full w-full object-cover" src={l.product.image} alt="" />
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-label-md text-label-md font-bold text-wine-night">{l.product.shortName}</h4>
                    <span className="whitespace-nowrap font-label-md text-label-md font-bold text-imperial-burgundy tabular-nums">
                      {formatNumber(l.lineTotal)} د.ع
                    </span>
                  </div>
                  {opts && <span className="font-label-sm text-label-sm text-on-surface-variant">{opts}</span>}
                  <span className="font-label-sm text-label-sm text-muted-rosewood">
                    الكمية: {l.qty} × {formatNumber(l.product.price)} د.ع
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rounded-xl bg-surface-container-low p-space-md shadow-sm">
        <div className="flex flex-col gap-2 font-body-sm text-body-sm text-on-surface-variant">
          <div className="flex items-center justify-between">
            <span>المجموع</span> <span className="font-medium text-warm-ink tabular-nums">{formatNumber(cart.subtotal)} د.ع</span>
          </div>
          {cart.discount > 0 && (
            <div className="flex items-center justify-between text-antique-gold">
              <span>خصم القسيمة ({cart.coupon?.code})</span>{' '}
              <span className="font-medium tabular-nums">-{formatNumber(cart.discount)} د.ع</span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span>التوصيل إلى {d.governorate}</span>
            <span className="font-medium text-warm-ink tabular-nums">{free ? 'مجاني' : `${formatNumber(shipping)} د.ع`}</span>
          </div>
        </div>
        <div className="my-3 flex w-full flex-col gap-[3px]" aria-hidden="true">
          <div className="h-px w-full bg-royal-gold/40" />
          <div className="h-px w-full bg-royal-gold/40" />
        </div>
        <div className="flex items-baseline justify-between">
          <div className="flex flex-col">
            <span className="font-label-md text-label-md font-bold text-wine-night">
              المبلغ المستحق {draft.payment === 'cod' ? 'عند الاستلام' : 'الآن'}
            </span>
            <span className="font-label-sm text-label-sm text-muted-rosewood">شامل التوصيل</span>
          </div>
          <span className="font-headline-md text-headline-md font-bold text-imperial-burgundy tabular-nums">
            {formatNumber(total)} <span className="font-body-sm text-body-sm">د.ع</span>
          </span>
        </div>
      </div>

      <div className="rounded-xl bg-surface-container-lowest/80 p-space-md shadow-sm">
        <label className="flex cursor-pointer select-none items-start gap-3">
          <input
            id="accept-terms"
            type="checkbox"
            checked={draft.acceptTerms}
            onChange={(e) => setAcceptTerms(e.target.checked)}
            onBlur={() => onBlur('terms')}
            aria-invalid={!!errors.terms}
            aria-describedby={errors.terms ? 'accept-terms-error' : undefined}
            className="mt-1 h-5 w-5 shrink-0 cursor-pointer rounded-sm accent-imperial-burgundy"
          />
          <span className="font-body-sm text-body-sm leading-relaxed text-warm-ink">
            أوافق على{' '}
            <Link
              href="/policies/shipping"
              target="_blank"
              className="font-medium text-imperial-burgundy underline decoration-royal-gold underline-offset-4"
            >
              سياسة الشحن والاستبدال
            </Link>{' '}
            و
            <Link
              href="/policies/terms"
              target="_blank"
              className="font-medium text-imperial-burgundy underline decoration-royal-gold underline-offset-4"
            >
              شروط الاستخدام
            </Link>
            .
          </span>
        </label>
        {errors.terms && (
          <p id="accept-terms-error" role="alert" className="mt-2 flex items-start gap-1.5 font-body-sm text-body-sm text-semantic-error">
            <Icon name="info" className="mt-0.5 shrink-0 text-[16px]" />
            <span>{errors.terms}</span>
          </p>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          ['local_shipping', 'توصيل لكل المحافظات'],
          ['published_with_changes', 'استبدال 7 أيام'],
          ['visibility', 'معاينة قبل الدفع'],
        ].map(([icon, label]) => (
          <div key={label} className="flex flex-col items-center justify-center gap-1 rounded-lg bg-surface-container p-2">
            <Icon name={icon!} className="text-[20px] text-antique-gold" />
            <span className="font-label-sm text-label-sm font-semibold text-wine-night">{label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ───────────── الصفحة ───────────── */

export default function CheckoutPage() {
  const cart = useCart();
  const checkout = useCheckout();
  const { settings } = useCatalog();
  // الدفع الإلكتروني غير مفعّل بعد: مسودة قديمة محفوظة بطريقة أخرى تعود للدفع عند الاستلام
  const { draft, setPayment: resetPayment } = checkout;
  useEffect(() => {
    if (draft.payment !== 'cod') resetPayment('cod');
  }, [draft.payment, resetPayment]);
  const orders = useOrders();
  const toast = useToast();
  const router = useRouter();
  const mobile = useIsMobile();
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [busy, setBusy] = useState(false);
  const placed = useRef(false);

  // محافظة أوقفها المالك بعد حفظ المسودة: نعود إلى أول محافظة متاحة
  const zones = deliverableGovernorates(settings);
  useEffect(() => {
    if (zones.length && !zones.some((g) => g.value === draft.delivery.governorate)) checkout.setDelivery({ governorate: zones[0]!.value });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.delivery.governorate, settings.deliveryZones]);

  // يختفي الخطأ فور أن يصبح الحقل صالحاً (دون انتظار ضغط الزر مرة أخرى)
  useEffect(() => {
    setErrors((prev) => {
      const stale = (Object.keys(prev) as FieldName[]).filter((f) => !fieldProblem(f, draft));
      if (!stale.length) return prev;
      const next = { ...prev };
      for (const f of stale) delete next[f];
      return next;
    });
  }, [draft]);

  const active = cart.items.filter((i) => i.available);

  if (!cart.ready) return <div className="min-h-[60vh]" role="status" aria-label="جارٍ التحميل" />;
  if (active.length === 0) return placed.current ? null : <Redirect to="/cart" />;

  // الأجور حسب المحافظة بنفس حساب الخادم
  const fee = shippingFeeFor(settings, draft.delivery.governorate);
  const totals = orderTotals(cart.subtotal, cart.coupon?.percent ?? 0, { ...settings, shippingFee: fee });
  const free = totals.shipping === 0;

  const onBlur = (f: FieldName) => {
    const problem = fieldProblem(f, draft);
    setErrors((prev) => {
      if (!problem && !prev[f]) return prev;
      const next = { ...prev };
      if (problem) next[f] = problem;
      else delete next[f];
      return next;
    });
  };

  const focusField = (f: FieldName) => {
    const el = document.getElementById(FIELD_IDS[f]);
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  };

  const submit = async () => {
    if (busy) return;
    const found: Partial<Record<FieldName, string>> = {};
    for (const f of FIELD_ORDER) {
      const problem = fieldProblem(f, draft);
      if (problem) found[f] = problem;
    }
    setErrors(found);
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) {
      toast.show('راجعي الحقول المميّزة بالأحمر', 'error');
      requestAnimationFrame(() => focusField(first));
      return;
    }
    setBusy(true);
    try {
      const order = await orders.placeOrder({
        customer: { name: draft.contact.name.trim(), phone: draft.contact.phone.trim(), email: draft.contact.email.trim() || undefined },
        delivery: { ...draft.delivery },
        payment: draft.payment,
        lines: active.map((l) => ({ productId: l.product.id, qty: l.qty, options: l.options })),
        couponCode: cart.coupon?.code,
      });
      placed.current = true;
      cart.clear();
      cart.removeCoupon();
      checkout.setAcceptTerms(false);
      toast.show(`تم استلام طلبكِ #${order.id}`, 'verified');
      router.replace(`/order-success/${order.id}`);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'تعذر إرسال الطلب، حاولي مجدداً.', 'error');
      setBusy(false);
    }
  };

  const form = (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-10"
    >
      <ContactSection errors={errors} onBlur={onBlur} />
      <DeliverySection errors={errors} onBlur={onBlur} fee={fee} free={free} />
      <PaymentSection />
      <Summary shipping={totals.shipping} total={totals.total} free={free} errors={errors} onBlur={onBlur} />
      {!mobile && (
        <button
          type="submit"
          disabled={busy}
          className="group relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-imperial-burgundy px-6 font-label-lg text-label-lg font-semibold text-ivory-canvas shadow-[0_10px_24px_rgba(78,24,37,0.28)] transition-all hover:bg-burgundy-600 active:translate-y-px disabled:opacity-60"
        >
          <span className="pointer-events-none absolute inset-0 rounded-xl shadow-[inset_0_0_0_1px_rgba(201,162,75,0.4)]" />
          <Icon name="lock" className="text-[18px] text-champagne-gold" />
          <span>{busy ? 'جارٍ الإرسال…' : 'إرسال الطلب'}</span>
        </button>
      )}
    </form>
  );

  if (mobile) {
    return (
      <div className="flex flex-col bg-ivory-canvas text-warm-ink selection:bg-rose-mist selection:text-wine-night">
        <MobileTopBar back onBack={() => router.push('/cart')} title="إتمام الطلب" end={false} heading />
        <main className="relative flex min-h-screen w-full flex-col px-margin-mobile pt-[calc(5rem+env(safe-area-inset-top,0px))]">
          <div className="flex w-full flex-col pb-32">{form}</div>
        </main>
        <div className="pb-safe fixed bottom-0 left-0 right-0 z-40 bg-ivory-canvas/95 shadow-[0_-4px_24px_rgba(42,3,13,0.06)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-md items-center justify-between gap-4 px-margin-mobile py-3">
            <div className="flex flex-col text-right">
              <span className="font-label-sm text-label-sm text-muted-rosewood">
                {draft.payment === 'cod' ? 'المستحق عند الاستلام' : 'الإجمالي'}
              </span>
              <div className="flex items-baseline gap-1">
                <span className="font-headline-md text-headline-md font-bold tracking-tight text-imperial-burgundy tabular-nums">
                  {formatNumber(totals.total)}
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
              <span>{busy ? 'جارٍ الإرسال…' : 'إرسال الطلب'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // الديسكتوب: النموذج الكامل + شريط جانبي ثابت بالإجمالي والمساعدة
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
            <div className="rounded-[20px] bg-surface-container-lowest p-6 shadow-[0_12px_40px_rgba(42,3,13,0.08)]">
              <div className="flex items-center justify-between pb-3">
                <div className="flex items-center gap-space-xs">
                  <span aria-hidden="true" className="text-[10px] text-royal-gold">
                    ◆
                  </span>
                  <h2 className="font-headline-md text-headline-md font-bold text-deep-oxblood">ملخص الطلب</h2>
                </div>
                <Link href="/cart" className="font-label-sm text-label-sm text-imperial-burgundy hover:underline">
                  تعديل السلة
                </Link>
              </div>
              <ul className="flex flex-col gap-3 border-y border-rose-mist/50 py-4">
                {active.map((l) => {
                  const opts = optionsText(l.product.category, l.options);
                  return (
                    <li key={l.key} className="flex items-center gap-3">
                      <img
                        src={l.product.image}
                        alt=""
                        className="h-14 w-14 shrink-0 rounded-xl object-cover shadow-[0_0_0_1px_rgba(201,162,75,0.35)]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-label-md text-label-md font-semibold text-deep-oxblood">{l.product.shortName}</p>
                        {opts && <p className="font-label-sm text-label-sm text-on-surface-variant">{opts}</p>}
                        <p className="font-label-sm text-label-sm text-muted-rosewood">الكمية: {l.qty}</p>
                      </div>
                      <span className="whitespace-nowrap font-label-md text-label-md font-bold text-imperial-burgundy tabular-nums">
                        {formatNumber(l.lineTotal)} د.ع
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-col gap-2 py-4 font-body-sm text-body-sm text-on-surface-variant">
                <div className="flex justify-between">
                  <span>المجموع الفرعي</span> <span className="tabular-nums text-warm-ink">{formatNumber(cart.subtotal)} د.ع</span>
                </div>
                {cart.discount > 0 && (
                  <div className="flex justify-between text-antique-gold">
                    <span>خصم القسيمة ({cart.coupon?.code})</span> <span className="tabular-nums">-{formatNumber(cart.discount)} د.ع</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>التوصيل</span>{' '}
                  <span className="tabular-nums text-warm-ink">{free ? 'مجاني' : `${formatNumber(totals.shipping)} د.ع`}</span>
                </div>
              </div>
              <div className="flex items-baseline justify-between border-t border-rose-mist/50 pt-4">
                <span className="font-headline-sm text-headline-sm font-bold text-deep-oxblood">
                  {draft.payment === 'cod' ? 'المستحق عند الاستلام' : 'الإجمالي'}
                </span>
                <span className="whitespace-nowrap font-mono text-[1.5rem] font-bold text-imperial-burgundy tabular-nums">
                  {formatNumber(totals.total)} د.ع
                </span>
              </div>
            </div>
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
