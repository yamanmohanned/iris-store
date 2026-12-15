'use client';

import Link from 'next/link';
import { useRouteOrder } from '@/hooks/useRouteOrder';
import { formatDate, formatNumber } from '@iris/shared';
import NotFoundPage from '@/views/store/system/NotFoundPage';
import { customerStatusLabels, paymentLabels } from '@/state/orders';
import { useToast } from '@/state/toast';
import { WhatsAppLink } from '@/components/common/WhatsAppLink';

/**
 * Stitch screen 6adf31ab8a964ca190694b05bf5b88c2
 * «IRIS | تأكيد استلام الطلب #1054 — تجربة الشراء الفاخرة»
 * Exported from the Stitch design, then connected to live data by hand.
 */
export default function OrderSuccessDesktop() {
  const toast = useToast();
  const order = useRouteOrder();
  const pieces = order ? order.lines.reduce((n, l) => n + l.qty, 0) : 0;
  if (!order) return <NotFoundPage />;
  return (
    <>
      <main className="w-full min-h-screen">
        <div className="flex flex-col w-full selection:bg-rose-mist selection:text-primary">
          <div className="relative w-full overflow-hidden">
            <div className="pointer-events-none absolute -top-40 right-1/4 w-96 h-96 rounded-full bg-champagne-gold/15 blur-3xl -z-10" />
            <div className="pointer-events-none absolute top-1/3 left-10 w-80 h-80 rounded-full bg-primary/10 blur-3xl -z-10" />
            <div className="max-w-7xl mx-auto px-gutter py-space-xl lg:py-space-2xl">
              <div className="flex items-center justify-between pb-space-lg mb-space-xl border-b border-hairline-burgundy">
                <div className="flex items-center gap-space-xs text-label-md font-label-md text-antique-gold">
                  <span className="material-symbols-outlined text-sm" aria-hidden="true">verified</span> <span>بوابة الاقتناء الآمن</span>{' '}
                  <span className="text-royal-gold/60 mx-1">/</span> <span className="text-on-surface">إشعار اعتماد الطلب</span>
                </div>
                <div className="flex items-center gap-space-xs text-label-sm font-label-sm text-muted-rosewood">
                  <span className="material-symbols-outlined text-base text-royal-gold" aria-hidden="true">lock</span>{' '}
                  <span>جلسة شراء مشفرة ومؤمنة بالكامل</span>
                </div>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-xl lg:gap-space-2xl items-start">
                <section className="lg:col-span-7 space-y-space-xl flex flex-col justify-start">
                  <div className="space-y-space-md bg-ivory-canvas/70 p-space-xl rounded-xl border border-hairline-burgundy relative overflow-hidden shadow-sm">
                    <div className="absolute -top-3 -right-3 w-8 h-8 rounded-full border border-royal-gold/40 flex items-center justify-center">
                      <span className="text-royal-gold text-[10px]">◆</span>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-space-md">
                      <div className="w-16 h-16 rounded-full bg-blush-surface border border-hairline-gold flex items-center justify-center shrink-0 shadow-inner group relative">
                        <div className="absolute inset-1 rounded-full border border-royal-gold/30" />
                        <svg
                          className="w-8 h-8 text-royal-gold transition-transform duration-500 group-hover:scale-110"
                          fill="none"
                          viewBox="0 0 32 32"
                        >
                          <path
                            d="M16 2L18.8 9.2L26 12L18.8 14.8L16 22L13.2 14.8L6 12L13.2 9.2L16 2Z"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="1.2"
                          />
                          <circle cx="16" cy="16" r="14" stroke="currentColor" strokeDasharray="2 3" strokeWidth="0.8" />
                          <path
                            d="M11 16.5L14.5 20L21 13"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="1.6"
                          />
                        </svg>
                      </div>
                      <div className="space-y-space-xs">
                        <span className="font-label-md text-label-md text-antique-gold tracking-widest block">تم الاستلام بنجاح</span>
                        <h1 className="font-headline-xl text-headline-xl text-primary leading-tight">استلمنا طلبكِ الفاخر</h1>
                        <p className="font-body-md text-body-md text-on-surface-variant">
                          شكراً لثقتكِ بآيريس ستور؛ استلمنا طلبكِ وسنتصل بكِ أو نراسلكِ على واتساب لتأكيده قبل تجهيزه.
                        </p>
                      </div>
                    </div>
                    <div className="relative py-space-xs flex items-center justify-center">
                      <div className="w-full flex flex-col gap-[3px]">
                        <div className="w-full h-px bg-royal-gold/35" />
                        <div className="w-full h-px bg-royal-gold/35" />
                      </div>
                      <div className="absolute px-3 bg-ivory-canvas text-royal-gold text-xs">◆</div>
                    </div>
                    <div className="bg-surface-container-lowest p-space-md sm:p-space-lg rounded-lg border border-imperial-burgundy/80 space-y-space-md shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-space-md">
                        <div>
                          <div className="font-label-sm text-label-sm text-muted-rosewood mb-0.5">الرقم المرجعي للطلب</div>
                          <div className="flex items-center gap-space-sm">
                            <span className="font-mono text-3xl font-semibold text-warm-ink tracking-wider" id="order-number-val">
                              #{order.id}
                            </span>{' '}
                            <button
                              className="h-8 px-space-sm bg-blush-surface hover:bg-rose-mist/60 text-primary border border-hairline-burgundy rounded-md flex items-center gap-1.5 transition-colors"
                              id="copy-btn"
                              title="نسخ رقم الطلب"
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(String(order.id)).catch(() => undefined);
                                toast.show('تم النسخ إلى الحافظة', 'content_copy');
                              }}
                            >
                              <span className="material-symbols-outlined text-base" aria-hidden="true">content_copy</span>{' '}
                              <span className="font-label-sm text-label-sm">نسخ</span>
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 px-space-md py-1.5 rounded-full bg-semantic-success-bg border border-royal-gold/50 shadow-sm">
                          <span className="w-2 h-2 rounded-full bg-semantic-success" />{' '}
                          <span className="font-label-md text-label-md text-semantic-success font-semibold">
                            {customerStatusLabels[order.status]}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-start gap-space-sm pt-space-xs text-on-surface-variant font-body-sm text-body-sm bg-parchment/40 p-space-sm rounded-md">
                        <span className="material-symbols-outlined text-royal-gold text-lg shrink-0 mt-0.5" aria-hidden="true">concierge</span>
                        <p>سنتصل بكِ هاتفياً أو عبر واتساب لتحديد موعد التوصيل، وتتابعين كل مرحلة من صفحة التتبع.</p>
                      </div>
                    </div>
                  </div>
                  <div className="bg-surface-container-lowest p-space-xl rounded-xl border border-hairline-burgundy shadow-sm space-y-space-md">
                    <div className="flex items-center justify-between">
                      <span className="font-headline-sm text-headline-sm text-warm-ink">مسار معالجة المقتنيات</span>{' '}
                      <span className="font-label-sm text-label-sm text-antique-gold flex items-center gap-1">
                        <span className="material-symbols-outlined text-sm" aria-hidden="true">schedule</span>
                        {' متابعة فورية'}
                      </span>
                    </div>
                    <div className="relative pt-space-sm pb-space-xs">
                      <div className="grid grid-cols-3 gap-space-xs sm:gap-space-md relative">
                        <div className="flex flex-col items-center text-center space-y-2 relative z-10">
                          <div className="w-9 h-9 rounded-full bg-royal-gold text-wine-night flex items-center justify-center shadow-md font-bold">
                            <span className="material-symbols-outlined text-lg" aria-hidden="true">check</span>
                          </div>
                          <div className="font-label-md text-label-md text-warm-ink font-semibold">تم استلام الطلب</div>
                          <span className="font-label-sm text-label-sm text-antique-gold">{formatDate(order.createdAt)}</span>
                        </div>
                        <div className="flex flex-col items-center text-center space-y-2 relative z-10">
                          <div className="w-9 h-9 rounded-full bg-ivory-canvas border-2 border-royal-gold text-royal-gold flex items-center justify-center relative shadow-sm">
                            <span className="w-2.5 h-2.5 rounded-full bg-royal-gold animate-ping absolute" />{' '}
                            <span className="w-2.5 h-2.5 rounded-full bg-royal-gold" />
                          </div>
                          <div className="font-label-md text-label-md text-primary font-semibold">التجهيز والتغليف</div>
                          <span className="font-label-sm text-label-sm text-muted-rosewood">تتابعينه في صفحة التتبع</span>
                        </div>
                        <div className="flex flex-col items-center text-center space-y-2 relative z-10">
                          <div className="w-9 h-9 rounded-full bg-surface-container-high border border-outline-variant text-muted-rosewood flex items-center justify-center">
                            <span className="material-symbols-outlined text-base" aria-hidden="true">local_shipping</span>
                          </div>
                          <div className="font-label-md text-label-md text-muted-rosewood">التوصيل والتسليم</div>
                          <span className="font-label-sm text-label-sm text-muted-rosewood">بغداد والمحافظات</span>
                        </div>
                        <div className="absolute top-[18px] right-[16%] left-[16%] h-0.5 flex z-0">
                          <div className="w-1/2 bg-royal-gold" />
                          <div className="w-1/2 bg-outline-variant/60" />
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-space-md pt-space-xs">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-space-md">
                      <Link
                        href={`/track-order?order=${order.id}`}
                        className="flex-1 py-3.5 px-space-lg rounded-xl bg-imperial-burgundy hover:bg-burgundy-600 text-ivory-canvas font-label-lg text-label-lg font-semibold flex items-center justify-center gap-space-sm transition-all duration-200 active:translate-y-px shadow-md"
                      >
                        <span className="material-symbols-outlined text-xl text-champagne-gold" aria-hidden="true">travel_explore</span>{' '}
                        <span>تتبع طلبي بالتفصيل</span>
                      </Link>
                      <WhatsAppLink className="flex-1 py-3.5 px-space-lg rounded-xl bg-parchment hover:bg-blush-surface text-primary border border-hairline-gold font-label-lg text-label-lg font-semibold flex items-center justify-center gap-space-sm transition-all duration-200 active:translate-y-px shadow-sm">
                        <span className="material-symbols-outlined text-xl text-semantic-success" aria-hidden="true">chat</span>{' '}
                        <span>راسلنا على واتساب مباشرة</span>
                      </WhatsAppLink>
                    </div>
                    <div className="flex items-center justify-center pt-space-xs">
                      <Link
                        href="/collections/necklaces"
                        className="inline-flex items-center gap-space-xs text-primary hover:text-burgundy-600 font-label-md text-label-md group transition-colors"
                      >
                        <span>متابعة التسوق</span>{' '}
                        <span className="material-symbols-outlined text-base transition-transform group-hover:-translate-x-1" aria-hidden="true">west</span>
                      </Link>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-space-sm pt-space-xs text-center">
                    <div className="p-space-sm rounded-lg bg-surface-container-low border border-imperial-burgundy/40">
                      <span className="material-symbols-outlined text-royal-gold text-xl block mx-auto mb-1" aria-hidden="true">call</span>{' '}
                      <span className="font-label-sm text-label-sm text-warm-ink font-medium block">نتصل لتحديد موعد التوصيل</span>
                    </div>
                    <div className="p-space-sm rounded-lg bg-surface-container-low border border-imperial-burgundy/40">
                      <span className="material-symbols-outlined text-royal-gold text-xl block mx-auto mb-1" aria-hidden="true">payments</span>{' '}
                      <span className="font-label-sm text-label-sm text-warm-ink font-medium block">الدفع عند الاستلام</span>
                    </div>
                    <div className="p-space-sm rounded-lg bg-surface-container-low border border-imperial-burgundy/40">
                      <span className="material-symbols-outlined text-royal-gold text-xl block mx-auto mb-1" aria-hidden="true">autorenew</span>{' '}
                      <span className="font-label-sm text-label-sm text-warm-ink font-medium block">استبدال خلال 7 أيام</span>
                    </div>
                  </div>
                </section>
                <section className="lg:col-span-5 space-y-space-lg">
                  <div className="bg-surface-container-lowest rounded-[20px] border border-hairline-burgundy shadow-[0_8px_30px_rgba(42,3,13,0.08),0_2px_8px_rgba(42,3,13,0.04)] p-space-lg sm:p-space-xl space-y-space-lg">
                    <div className="flex items-center justify-between pb-space-sm border-b border-hairline-burgundy">
                      <div className="flex items-center gap-space-xs">
                        <span className="text-royal-gold text-xs">◆</span>
                        <h2 className="font-headline-sm text-headline-sm text-primary">ملخص مقتنيات الطلب</h2>
                      </div>
                      <span className="font-mono text-label-sm text-label-sm text-muted-rosewood">
                        {pieces}
                        {' قطعة مختارة'}
                      </span>
                    </div>
                    {order.lines.map((l) => (
                      <div
                        className="flex items-start gap-space-md pb-space-md border-b border-hairline-burgundy last:border-b-0 last:pb-0"
                        key={l.productId + (l.options?.size ?? '')}
                      >
                        <div className="relative w-20 h-24 rounded-t-full rounded-b-md overflow-hidden border border-hairline-gold shrink-0 bg-parchment shadow-sm">
                          <img alt={l.name} className="w-full h-full object-cover" src={l.image} />
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-start justify-between gap-space-xs">
                            <h3 className="font-label-lg text-label-lg text-warm-ink leading-snug">{l.name}</h3>
                            <span className="font-mono text-label-md text-label-md font-semibold text-primary whitespace-nowrap">
                              {formatNumber(l.price * l.qty)}
                              {' د.ع'}
                            </span>
                          </div>
                          <p className="font-body-sm text-body-sm text-muted-rosewood">
                            {l.options?.size ? `المقاس: ${l.options.size} · ` : ``}
                            {l.options?.metal ?? 'قطعة من آيريس'}
                          </p>
                          <div className="flex items-center justify-between pt-1">
                            <span className="font-mono text-label-sm text-label-sm text-outline px-1.5 py-0.5 rounded-sm bg-surface-container-low">
                              {'SKU: '}
                              {l.sku}
                            </span>{' '}
                            <span className="font-label-sm text-label-sm text-on-surface-variant font-medium">
                              {'الكمية: '}
                              {l.qty}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                    <div className="bg-ivory-canvas p-space-md rounded-lg border border-hairline-burgundy space-y-space-sm text-body-sm font-body-sm">
                      <div className="flex items-start gap-space-xs">
                        <span className="material-symbols-outlined text-royal-gold text-base mt-0.5" aria-hidden="true">location_on</span>
                        <div>
                          <span className="font-label-sm text-label-sm text-antique-gold block">عنوان الاستلام المعتمد:</span>{' '}
                          <span className="text-on-surface">
                            {order.delivery.governorate}
                            {' — '}
                            {order.delivery.district}
                            {order.delivery.neighborhood ? `، ${order.delivery.neighborhood}` : ``}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-start gap-space-xs pt-1 border-t border-imperial-burgundy/50">
                        <span className="material-symbols-outlined text-royal-gold text-base mt-0.5" aria-hidden="true">shield</span>
                        <div>
                          <span className="font-label-sm text-label-sm text-antique-gold block">طريقة التسليم:</span>{' '}
                          <span className="text-on-surface">توصيل إلى العنوان مع المعاينة قبل الدفع</span>
                        </div>
                      </div>
                      <div className="flex items-start gap-space-xs pt-1 border-t border-imperial-burgundy/50">
                        <span className="material-symbols-outlined text-royal-gold text-base mt-0.5" aria-hidden="true">payments</span>
                        <div>
                          <span className="font-label-sm text-label-sm text-antique-gold block">خيار التسديد:</span>{' '}
                          <span className="text-on-surface">{paymentLabels[order.payment]}</span>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-space-xs pt-space-xs font-body-sm text-body-sm">
                      <div className="flex items-center justify-between text-on-surface-variant">
                        <span>المجموع الفرعي</span>{' '}
                        <span className="font-mono text-warm-ink">
                          {formatNumber(order.subtotal)}
                          {' د.ع'}
                        </span>
                      </div>
                      {order.discount > 0 && (
                        <div className="flex items-center justify-between text-antique-gold">
                          <span>خصم القسيمة ({order.couponCode})</span>{' '}
                          <span className="font-mono">-{formatNumber(order.discount)} د.ع</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-on-surface-variant">
                        <span>أجور التوصيل</span>{' '}
                        <span className="font-mono text-warm-ink">
                          {order.shipping === 0 ? `مجاني` : `${formatNumber(order.shipping)} د.ع`}
                        </span>
                      </div>
                      <div className="py-space-xs">
                        <div className="w-full flex flex-col gap-[3px]">
                          <div className="w-full h-px bg-royal-gold" />
                          <div className="w-full h-px bg-royal-gold" />
                        </div>
                      </div>
                      <div className="flex items-baseline justify-between pt-1">
                        <div>
                          <span className="font-headline-sm text-headline-sm text-primary block">
                            {order.payment === 'cod' ? 'المبلغ المستحق عند الاستلام' : 'إجمالي الطلب'}
                          </span>{' '}
                          <span className="font-label-sm text-label-sm text-muted-rosewood">شامل كافة الضرائب وتأمين النقل</span>
                        </div>
                        <div className="text-left">
                          <span className="font-headline-lg text-headline-lg font-bold text-imperial-burgundy tracking-tight">
                            {formatNumber(order.total)}
                          </span>{' '}
                          <span className="font-headline-sm text-headline-sm text-antique-gold mr-1">د.ع</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="relative bg-deep-oxblood text-ivory-canvas rounded-[20px] p-space-lg border border-royal-gold/30 overflow-hidden shadow-lg">
                    <div className="absolute inset-0 bg-linear-to-t from-wine-night via-transparent to-transparent opacity-80 pointer-events-none" />
                    <div className="relative z-10 flex items-center gap-space-md">
                      <div className="w-24 h-28 rounded-t-full rounded-b-lg overflow-hidden border border-royal-gold/60 shrink-0 bg-wine-night shadow-md">
                        <img
                          alt="قطعة من آيريس ستور"
                          className="w-full h-full object-cover transition-transform duration-700 hover:scale-110"
                          src="/images/instagram/swan-box.jpg"
                        />
                      </div>
                      <div className="space-y-space-xs">
                        <div className="flex items-center gap-1 text-royal-gold">
                          <span className="text-xs">◆</span>{' '}
                          <span className="font-label-sm text-label-sm uppercase tracking-wider text-champagne-gold">آيريس ستور</span>
                        </div>
                        <h4 className="font-headline-sm text-headline-sm text-champagne-gold font-semibold">شكراً لأنكِ اخترتِنا</h4>
                        <p className="font-body-sm text-body-sm text-surface-variant">تابعي جديدنا على إنستغرام قبل الجميع.</p>
                      </div>
                    </div>
                    <div className="absolute bottom-2 left-2 text-royal-gold/30 text-xs">◆</div>
                    <div className="absolute top-2 right-2 text-royal-gold/30 text-xs">◆</div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
