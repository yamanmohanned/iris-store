'use client';

import Link from 'next/link';
import { Icon } from '@/components/common/Icon';
import { useCatalog } from '@/data/catalog';
import { useContactLinks } from '@/lib/contact';
import { formatNumber } from '@iris/shared';
import { useWishlist } from '@/state/wishlist';

/**
 * Stitch screen 5b652e468a824b46ae8f0fc03f53f4ee
 * «IRIS | آيريس — الصفحة الرئيسية (الجزء الأوسط)»
 * Exported from the Stitch design; maintained by hand since.
 */
export default function HomeMiddle() {
  const { visibleProducts: products } = useCatalog();
  const contact = useContactLinks();
  const wishlist = useWishlist();
  const withVideo = products.filter((p) => p.videos?.length);
  const inStock = products.filter((p) => p.stock > 0);
  // الأكثر طلباً: ما وسمه المالك «الأكثر طلباً» أولاً، ثم بقية القطع المتوفرة
  const bestsellers = [...inStock.filter((p) => p.badge === 'bestseller'), ...inStock.filter((p) => p.badge !== 'bestseller')].slice(0, 5);
  const featured = bestsellers[0];
  const offers = inStock.filter((p) => p.oldPrice && p.oldPrice > p.price).slice(0, 4);
  // مع كتالوج صغير تكرر «المختارات» ما في «وصل حديثاً» نفسه، فتظهر فقط حين يكبر المتجر
  const showPicks = products.length > 8;
  return (
    <>
      {showPicks && (
        <section className="relative w-full bg-parchment py-space-3xl overflow-hidden" id="section-bestsellers">
          <div className="absolute inset-0 pointer-events-none opacity-[0.035] text-imperial-burgundy">
            <svg className="w-full h-full" fill="none" height="80" viewBox="0 0 80 80" width="80" xmlns="http://www.w3.org/2000/svg">
              <path
                d="M40 0L80 40L40 80L0 40Z M40 10L70 40L40 70L10 40Z M40 22L58 40L40 58L22 40Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
              />
            </svg>
          </div>
          <div className="relative max-w-7xl mx-auto px-6 lg:px-12">
            <div className="text-center max-w-2xl mx-auto mb-16 fade-up-item">
              <span className="font-label-sm text-label-sm text-antique-gold font-semibold tracking-widest uppercase block mb-2">
                مختارات آيريس
              </span>
              <div className="overflow-hidden">
                <h2 className="font-headline-xl text-headline-xl text-warm-ink font-bold line-reveal">قطع اخترناها لكِ</h2>
              </div>
              <p className="font-body-md text-body-md text-muted-rosewood mt-3">من أحدث ما وصل وأكثر ما يُسأل عنه</p>
              <div className="twin-divider flex items-center justify-center gap-3 mt-6">
                <div className="twin-line-left flex flex-col gap-[3px] w-24 sm:w-36">
                  <span className="h-px w-full bg-royal-gold/60" /> <span className="h-px w-full bg-royal-gold/30" />
                </div>
                <span className="diamond-center text-[10px] text-royal-gold inline-block">◆</span>
                <div className="twin-line-right flex flex-col gap-[3px] w-24 sm:w-36">
                  <span className="h-px w-full bg-royal-gold/60" /> <span className="h-px w-full bg-royal-gold/30" />
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
              {featured && (
                <div className="lg:col-span-5 lg:sticky lg:top-28">
                  <Link
                    href={`/products/${featured.slug}`}
                    className="block relative p-3 rounded-t-[140px] rounded-b-2xl bg-surface-container/60 shadow-[0_12px_36px_rgba(42,3,13,0.08)]"
                  >
                    <div className="relative w-full aspect-4/5 rounded-t-[132px] rounded-b-xl overflow-hidden curtain-reveal bg-deep-oxblood">
                      <img
                        alt={featured.shortName}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover transition-transform duration-700 ease-out hover:scale-105"
                        src={featured.image}
                      />
                      <div className="absolute inset-2.5 rounded-t-[124px] rounded-b-lg border border-royal-gold/40 pointer-events-none" />
                      <div className="absolute top-6 inset-x-0 flex justify-center">
                        <span className="px-3.5 py-1 rounded-full bg-deep-oxblood/85 backdrop-blur-sm text-champagne-gold font-label-sm text-label-sm border border-royal-gold/50 shadow-md">
                          مختارة
                        </span>
                      </div>
                    </div>
                    <div className="mt-4 p-4 rounded-xl bg-ivory-canvas/90 border border-hairline-burgundy flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-headline-sm text-headline-sm text-warm-ink font-bold truncate">{featured.shortName}</h3>
                        <p className="font-label-sm text-label-sm text-antique-gold mt-0.5 truncate">{featured.metal}</p>
                      </div>
                      <span className="shrink-0 font-headline-sm text-headline-sm text-imperial-burgundy font-bold tabular-nums">
                        {formatNumber(featured.price)} د.ع
                      </span>
                    </div>
                  </Link>
                </div>
              )}
              <div className="lg:col-span-7 flex flex-col divide-y divide-hairline-burgundy">
                {bestsellers.map((p, i) => (
                  <Link
                    key={p.id}
                    href={`/products/${p.slug}`}
                    className="py-5 first:pt-0 last:pb-0 flex items-center justify-between gap-4 group transition-colors duration-300 hover:bg-blush-surface/30 px-3 rounded-xl fade-up-item"
                  >
                    <div className="flex items-center gap-4 sm:gap-6 min-w-0">
                      <span className="font-display-lg text-3xl sm:text-4xl text-royal-gold/70 font-semibold tracking-tight shrink-0 select-none group-hover:text-imperial-burgundy transition-colors tabular-nums">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-royal-gold/30 shrink-0 bg-surface-container">
                        <img
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                          src={p.image}
                        />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-headline-sm text-headline-sm text-warm-ink font-bold truncate group-hover:text-imperial-burgundy transition-colors">
                          {p.shortName}
                        </h3>
                        <p className="font-body-sm text-body-sm text-muted-rosewood mt-0.5 truncate">{p.summary || p.metal}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 sm:gap-6 shrink-0 text-left">
                      <span className="font-label-lg text-label-lg text-imperial-burgundy font-bold tabular-nums">
                        {formatNumber(p.price)} د.ع
                      </span>
                      <span className="hidden sm:inline-flex items-center gap-1 font-label-sm text-label-sm text-antique-gold group-hover:text-imperial-burgundy transition-colors py-2 px-3 rounded-lg group-hover:bg-blush-surface">
                        التفاصيل
                        <Icon name="arrow_back" className="text-[16px] transition-transform group-hover:-translate-x-1" />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}
      {offers.length > 0 && (
        <>
          <div className="relative w-full overflow-hidden leading-none bg-parchment text-burgundy-800 pointer-events-none -my-1">
            <svg className="w-full h-12 sm:h-20 lg:h-24 block" fill="currentColor" preserveAspectRatio="none" viewBox="0 0 1440 80">
              <path d="M0,0 C360,65 1080,65 1440,0 L1440,80 L0,80 Z" />
            </svg>
            <div className="absolute inset-x-0 bottom-0 h-px bg-linear-to-r from-transparent via-royal-gold/45 to-transparent" />
          </div>
          <section className="relative w-full bg-burgundy-800 text-ivory-canvas py-space-3xl overflow-hidden" id="section-flash-sale">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] bg-radial from-royal-gold/10 via-transparent to-transparent rounded-full pointer-events-none blur-3xl" />
            <div className="relative max-w-7xl mx-auto px-6 lg:px-12">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 mb-16 pb-8 border-b border-royal-gold/25">
                <div className="fade-up-item">
                  <span className="font-label-sm text-label-sm text-champagne-gold font-semibold tracking-widest uppercase block mb-2">
                    عروض لفترة محدودة
                  </span>
                  <div className="overflow-hidden">
                    <h2 className="font-headline-xl text-headline-xl text-ivory-canvas font-bold line-reveal">عروض آيريس</h2>
                  </div>
                  <p className="font-body-md text-body-md text-rose-mist/80 mt-2">قطع مختارة بأسعار مخفّضة لفترة محدودة</p>
                </div>
                <Link
                  href="/collections/offers"
                  className="inline-flex shrink-0 items-center gap-2 self-start lg:self-end px-5 py-2.5 rounded-xl border border-royal-gold/45 text-champagne-gold font-label-lg text-label-lg hover:bg-royal-gold/10 transition-colors"
                >
                  كل العروض
                  <Icon name="arrow_back" className="text-[18px]" />
                </Link>
              </div>
              <div className="flex flex-wrap justify-center gap-6">
                {offers.map((p) => {
                  const pct = Math.round(((p.oldPrice! - p.price) / p.oldPrice!) * 100);
                  const liked = wishlist.has(p.id);
                  return (
                    <div
                      key={p.id}
                      className="group relative rounded-2xl bg-wine-night border border-royal-gold/30 p-4 flex flex-col justify-between transition-all duration-300 hover:border-royal-gold/70 hover:shadow-[0_16px_40px_rgba(42,3,13,0.4)] fade-up-item w-full sm:w-[calc((100%-1.5rem)/2)] lg:w-[calc((100%-4.5rem)/4)]"
                    >
                      <div>
                        <div className="relative w-full aspect-4/5 rounded-t-xl rounded-b-lg overflow-hidden bg-deep-oxblood">
                          <Link href={`/products/${p.slug}`} aria-label={p.shortName} className="absolute inset-0 z-10" />
                          <img
                            alt={p.shortName}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                            src={p.image}
                          />
                          <div className="absolute inset-0 bg-linear-to-t from-wine-night/70 via-transparent to-transparent pointer-events-none" />
                          <div className="absolute top-3 right-3 z-20">
                            <span className="inline-block px-2.5 py-1 rounded-full bg-imperial-burgundy text-champagne-gold font-label-sm text-label-sm font-bold border border-royal-gold/50 shadow-sm tabular-nums">
                              -{pct}%
                            </span>
                          </div>
                          <button
                            aria-label={liked ? 'إزالة من المفضلة' : 'أضف إلى المفضلة'}
                            aria-pressed={liked}
                            onClick={() => wishlist.toggle(p.id)}
                            className="absolute top-3 left-3 z-20 w-8 h-8 rounded-full bg-wine-night/60 backdrop-blur-sm border border-royal-gold/30 text-rose-mist hover:text-champagne-gold flex items-center justify-center transition-colors"
                            type="button"
                          >
                            <Icon name="favorite" fill={liked} className="text-[18px]" />
                          </button>
                        </div>
                        <Link href={`/products/${p.slug}`} className="mt-4 block">
                          <h3 className="font-headline-sm text-headline-sm text-ivory-canvas font-semibold group-hover:text-champagne-gold transition-colors truncate">
                            {p.shortName}
                          </h3>
                          <p className="font-body-sm text-body-sm text-rose-mist/70 mt-1 truncate">{p.summary || p.metal}</p>
                        </Link>
                      </div>
                      <div className="mt-5 pt-3 border-t border-royal-gold/20 flex items-center justify-between">
                        <div className="flex flex-col">
                          <span className="font-label-sm text-label-sm line-through text-outline-variant tabular-nums">
                            {formatNumber(p.oldPrice!)} د.ع
                          </span>
                          <span className="font-label-lg text-label-lg text-champagne-gold font-bold tabular-nums">
                            {formatNumber(p.price)} د.ع
                          </span>
                        </div>
                        <button
                          className="add-to-cart-trigger btn-sweep px-3.5 py-2 rounded-xl bg-imperial-burgundy hover:bg-burgundy-600 active:scale-95 border border-royal-gold/40 text-ivory-canvas font-label-md text-label-md flex items-center gap-1.5 transition-all"
                          data-name={p.shortName}
                          type="button"
                        >
                          <Icon name="add_shopping_cart" className="text-[16px]" /> أضف للسلة
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </>
      )}
      {withVideo.length > 0 && (
        <section className="relative w-full overflow-hidden bg-wine-night py-space-3xl text-ivory-canvas" id="section-videos">
          <div className="relative mx-auto max-w-7xl px-6 lg:px-12">
            <div className="mx-auto mb-12 max-w-2xl text-center fade-up-item">
              <span className="mb-2 block font-label-sm text-label-sm font-semibold tracking-widest text-champagne-gold">
                شاهديها قبل أن تطلبيها
              </span>
              <h2 className="font-headline-xl text-headline-xl font-bold text-ivory-canvas">قطعنا بالفيديو</h2>
              <p className="mt-3 font-body-md text-body-md text-rose-mist/80">فيديوهات قصيرة من القطع نفسها.</p>
            </div>
            <div className="flex flex-wrap justify-center gap-6">
              {withVideo.slice(0, 4).map((p) => (
                <Link
                  key={p.id}
                  href={`/products/${p.slug}`}
                  className="group block fade-up-item w-[calc((100%-1.5rem)/2)] lg:w-[calc((100%-4.5rem)/4)]"
                >
                  <div className="relative aspect-3/4 overflow-hidden rounded-t-[90px] rounded-b-2xl border border-royal-gold/35 bg-deep-oxblood">
                    <video
                      src={p.videos![0]}
                      poster={p.image}
                      muted
                      loop
                      autoPlay
                      playsInline
                      preload="metadata"
                      aria-label={`فيديو ${p.shortName}`}
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <span className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-wine-night/70 px-2 py-0.5 font-label-sm text-label-sm text-ivory-canvas backdrop-blur-sm">
                      <Icon name="play_circle" fill className="text-[14px]" />
                      فيديو
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between gap-2">
                    <h3 className="truncate font-headline-sm text-headline-sm font-semibold text-ivory-canvas group-hover:text-champagne-gold">
                      {p.shortName}
                    </h3>
                    <span className="shrink-0 font-label-lg text-label-lg font-bold text-champagne-gold tabular-nums">
                      {formatNumber(p.price)} د.ع
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
      {contact.instagram && (
        <section className="w-full bg-blush-surface py-space-2xl" id="section-instagram">
          <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-5 px-6 text-center md:flex-row md:text-right">
            <div>
              <h2 className="font-headline-lg text-headline-lg font-bold text-warm-ink">جديدنا أولاً على إنستغرام</h2>
              <p className="mt-1 font-body-md text-body-md text-muted-rosewood">
                ننشر كل قطعة جديدة بالصور والفيديو، ويمكنكِ الطلب برسالة مباشرة أيضاً.
              </p>
            </div>
            <a
              href={contact.instagram}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-imperial-burgundy px-6 py-3 font-label-lg text-label-lg text-ivory-canvas shadow-[0_8px_24px_rgba(78,24,37,0.22)] hover:bg-burgundy-600"
            >
              <Icon name="photo_camera" className="text-[18px] text-champagne-gold" />
              <span dir="ltr">@{contact.instagramHandle}</span>
            </a>
          </div>
        </section>
      )}
    </>
  );
}
