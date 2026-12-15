'use client';

import Link from 'next/link';
import { Icon } from '@/components/common/Icon';
import { badgeLabels, useCatalog } from '@/data/catalog';
import { cn } from '@/lib/cn';
import { formatNumber, piecesCount } from '@iris/shared';
import { DEFAULT_HERO_IMAGE } from '@/views/mobile/home/MobileHome';
import { useWishlist } from '@/state/wishlist';

/** ارتفاعات وأقواس بطاقات الأقسام المتفاوتة (من التصميم الأصلي)، تتكرر لأي عدد من الأقسام. */
const ARCHES = [
  { h: 320, r: 120 },
  { h: 360, r: 140 },
  { h: 310, r: 110 },
  { h: 350, r: 135 },
  { h: 330, r: 125 },
];

/**
 * Stitch screen 5f1b5f478c0343389da4dfffe9fb9c89
 * «IRIS | آيريس — الصفحة الرئيسية الفاخرة»
 * Exported from the Stitch design; maintained by hand since.
 */
export default function HomeHero() {
  const { visibleCategories: categories, visibleProducts: products, settings } = useCatalog();
  const wishlist = useWishlist();
  // «وصل حديثاً»: القطع الجديدة أولاً ثم بقية الكتالوج — من لوحة الإدارة لا من نص ثابت
  const arrivals = [...products.filter((p) => p.badge === 'new'), ...products.filter((p) => p.badge !== 'new')].slice(0, 8);
  // صورة البطل: أول قطعة لها فيديو (صورها الأوضح عادة)، وإلا أول قطعة، وإلا غلاف الإعدادات
  // صورة البطل: غلاف المالك من الإعدادات أولاً، والشريط تحته لقطعته إن كانت صورتها، وإلا أول قطعة لها فيديو
  const cover = settings.heroImage;
  const heroProduct =
    (cover ? products.find((p) => p.image === cover || p.gallery.includes(cover)) : undefined) ??
    products.find((p) => p.videos?.length) ??
    products[0];
  const heroImage = cover || heroProduct?.image || DEFAULT_HERO_IMAGE;
  return (
    <>
      <div
        className="absolute top-12 left-0 w-[500px] h-[500px] bg-imperial-burgundy/5 rounded-full blur-[140px] pointer-events-none -z-10"
        id="parallax-glow-1"
      />
      <div
        className="absolute top-[480px] right-0 w-[420px] h-[420px] bg-royal-gold/10 rounded-full blur-[120px] pointer-events-none -z-10"
        id="parallax-glow-2"
      />
      <section className="w-full max-w-[1360px] mx-auto px-6 lg:px-12 pt-6 pb-16 lg:pb-24 relative" id="hero-section">
        <div className="absolute top-0 left-1/2 pointer-events-none opacity-40 floating-iris-ornament z-0 hidden lg:block">
          <svg fill="none" height="42" stroke="#8A6620" strokeWidth="1.2" viewBox="0 0 48 48" width="42">
            <circle cx="24" cy="24" opacity="0.4" r="22" />
            <path d="M24 6 C24 16 16 24 6 24 C16 24 24 32 24 42 C24 32 32 24 42 24 C32 24 24 16 24 6 Z" />
            <circle cx="24" cy="24" fill="#C9A24B" r="2.5" />
          </svg>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center min-h-[620px] relative z-10">
          <div className="lg:col-span-7 flex flex-col items-start pr-0 lg:pr-2" id="hero-text-zone">
            <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-champagne-gold/25 border border-royal-gold/30 text-antique-gold font-label-md text-label-md mb-6 shimmer-active">
              <span className="text-[8px] text-royal-gold">◆</span>{' '}
              <span className="font-medium tracking-wide">آيريس ستور · إكسسوارات</span>{' '}
              <span className="text-[8px] text-royal-gold">◆</span>
            </div>
            <h1 className="font-headline-xl text-4xl lg:text-[46px] font-bold text-warm-ink leading-[1.3] mb-6 tracking-tight max-w-xl">
              <span className="block overflow-hidden py-1">
                <span className="block line-reveal revealed" style={{ transitionDelay: '50ms' }}>
                  التفاصيل الصغيرة
                </span>
              </span>{' '}
              <span className="block overflow-hidden py-1">
                <span className="block line-reveal revealed text-imperial-burgundy" style={{ transitionDelay: '150ms' }}>
                  تصنع الفرق
                </span>
              </span>
            </h1>
            <p
              className="font-body-lg text-body-lg text-muted-rosewood max-w-[500px] leading-relaxed mb-8 fade-up-item revealed"
              style={{ transitionDelay: '240ms' }}
            >
              قلائد وتطقيمات كبلز وإكسسوارات بطلاء ثابت، مختارة بعناية وتصل إلى باب بيتكِ في جميع محافظات العراق.
            </p>
            <div
              className="flex flex-wrap items-center gap-5 mb-12 fade-up-item revealed"
              id="hero-cta-group"
              style={{ transitionDelay: '320ms' }}
            >
              <Link
                href="/collections/all"
                className="btn-sweep group relative inline-flex items-center gap-3 px-8 py-3.5 rounded-xl bg-imperial-burgundy text-ivory-canvas font-label-lg text-label-lg shadow-[0_8px_24px_rgba(78,24,37,0.22)] hover:bg-burgundy-600 active:scale-[0.98] active:translate-y-px transition-all duration-200 border border-royal-gold/45"
              >
                <span className="absolute inset-[1.5px] rounded-[10px] border border-royal-gold/30 pointer-events-none" />{' '}
                <span className="tracking-wide relative z-10">تصفّحي القطع</span>{' '}
                <span className="material-symbols-outlined text-[19px] group-hover:-translate-x-1 transition-transform duration-200 relative z-10" aria-hidden="true">
                  arrow_forward
                </span>
              </Link>{' '}
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-transparent text-imperial-burgundy font-label-lg text-label-lg hover:bg-blush-surface active:scale-[0.98] transition-all duration-200"
              >
                <span>تواصلي معنا</span> <span className="material-symbols-outlined text-[18px] text-royal-gold" aria-hidden="true">chat</span>
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-6 pt-2 border-t border-royal-gold/20 w-full max-w-lg">
              <div className="flex items-center gap-3 fade-up-item revealed" style={{ transitionDelay: '380ms' }}>
                <div className="w-10 h-10 rounded-full bg-blush-surface flex items-center justify-center shrink-0 text-imperial-burgundy border border-royal-gold/25 shadow-sm">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">photo_library</span>
                </div>
                <div className="flex flex-col">
                  <span className="font-label-md text-label-md font-semibold text-warm-ink">صور حقيقية</span>{' '}
                  <span className="font-label-sm text-[11px] text-muted-rosewood">من القطع نفسها</span>
                </div>
              </div>
              <div className="flex items-center gap-3 fade-up-item revealed" style={{ transitionDelay: '430ms' }}>
                <div className="w-10 h-10 rounded-full bg-blush-surface flex items-center justify-center shrink-0 text-imperial-burgundy border border-royal-gold/25 shadow-sm">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">payments</span>
                </div>
                <div className="flex flex-col">
                  <span className="font-label-md text-label-md font-semibold text-warm-ink">دفع عند الاستلام</span>{' '}
                  <span className="font-label-sm text-[11px] text-muted-rosewood">كل محافظات العراق</span>
                </div>
              </div>
              <div className="flex items-center gap-3 fade-up-item revealed" style={{ transitionDelay: '480ms' }}>
                <div className="w-10 h-10 rounded-full bg-blush-surface flex items-center justify-center shrink-0 text-imperial-burgundy border border-royal-gold/25 shadow-sm">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">local_shipping</span>
                </div>
                <div className="flex flex-col">
                  <span className="font-label-md text-label-md font-semibold text-warm-ink">توصيل سريع</span>{' '}
                  <span className="font-label-sm text-[11px] text-muted-rosewood">لكل المحافظات</span>
                </div>
              </div>
            </div>
          </div>
          <div className="lg:col-span-5 flex flex-col items-center justify-center relative" id="hero-image-zone">
            <div className="relative w-full max-w-[420px]">
              <div className="absolute -inset-2 bg-champagne-gold/30 rounded-t-[190px] rounded-b-[24px] blur-xs -z-10" />
              {/* بلا ستارة كشف: الصورة الرئيسية يجب أن تظهر فور تحميلها، حتى لو تأخر السكربت أو توقفت الحركة */}
              <div className="relative w-full h-[510px] rounded-t-[180px] rounded-b-2xl overflow-hidden bg-wine-night shadow-[0_20px_48px_rgba(42,3,13,0.18)]">
                <div className="absolute inset-0 rounded-t-[180px] rounded-b-2xl shadow-[inset_0_0_0_1px_rgba(201,162,75,0.45)] pointer-events-none z-20" />
                <div className="absolute top-6 right-6 text-champagne-gold/80 text-[10px] z-20 select-none">◆</div>
                <div className="absolute top-6 left-6 text-champagne-gold/80 text-[10px] z-20 select-none">◆</div>
                <div className="absolute bottom-6 right-6 text-champagne-gold/60 text-[9px] z-20 select-none">◆</div>
                <div className="absolute bottom-6 left-6 text-champagne-gold/60 text-[9px] z-20 select-none">◆</div>
                <img
                  alt={heroProduct?.shortName ?? ''}
                  className="w-full h-full object-cover object-center transition-transform duration-1600 ease-out will-change-transform scale-[1.08]"
                  id="hero-kenburns-img"
                  src={heroImage}
                />
                <div className="absolute inset-x-0 bottom-0 h-28 bg-linear-to-t from-wine-night/85 via-wine-night/30 to-transparent pointer-events-none z-10" />
                <div className="absolute bottom-4 right-6 left-6 flex items-center justify-between z-20">
                  <span className="font-headline-sm text-sm font-semibold text-champagne-gold">صورة حقيقية للقطعة</span>
                  {heroProduct?.metal && <span className="font-label-sm text-label-sm text-champagne-gold/90">{heroProduct.metal}</span>}
                </div>
              </div>
              {heroProduct && (
                <Link
                  href={`/products/${heroProduct.slug}`}
                  className="mt-4 flex items-center justify-between px-5 py-3 rounded-full bg-blush-surface border border-royal-gold/30 shadow-sm hover:bg-rose-mist/60 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-royal-gold" />{' '}
                    <span className="font-label-md text-label-md font-semibold text-warm-ink">{heroProduct.shortName}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="font-label-md text-label-md font-bold text-imperial-burgundy tracking-tight tabular-nums">
                      {formatNumber(heroProduct.price)}
                    </span>{' '}
                    <span className="font-label-sm text-label-sm text-antique-gold">د.ع</span>
                  </div>
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>
      <section
        aria-label="شريط الثقة والضمانات"
        className="w-full bg-deep-oxblood border-y border-royal-gold/45 py-3.5 overflow-hidden select-none relative z-10"
      >
        <div className="animate-marquee whitespace-nowrap flex items-center text-champagne-gold font-label-md text-label-md tracking-wider">
          <div className="flex items-center shrink-0 space-x-reverse space-x-12 px-6">
            <span className="flex items-center gap-2.5">
              <span className="text-royal-gold text-[10px]">◆</span>ستانلس ستيل ومعادن بطلاء ثابت
            </span>{' '}
            <span className="flex items-center gap-2.5">
              <span className="text-royal-gold text-[10px]">◆</span>توصيل لجميع محافظات العراق
            </span>{' '}
            <span className="flex items-center gap-2.5">
              <span className="text-royal-gold text-[10px]">◆</span>صور وفيديو حقيقية لكل قطعة
            </span>{' '}
            <span className="flex items-center gap-2.5">
              <span className="text-royal-gold text-[10px]">◆</span>إمكانية الاستبدال والاسترجاع خلال 7 أيام
            </span>{' '}
            <span className="flex items-center gap-2.5">
              <span className="text-royal-gold text-[10px]">◆</span>الدفع نقداً عند الاستلام
            </span>
          </div>
          <div className="flex items-center shrink-0 space-x-reverse space-x-12 px-6">
            <span className="flex items-center gap-2.5">
              <span className="text-royal-gold text-[10px]">◆</span>ستانلس ستيل ومعادن بطلاء ثابت
            </span>{' '}
            <span className="flex items-center gap-2.5">
              <span className="text-royal-gold text-[10px]">◆</span>توصيل لجميع محافظات العراق
            </span>{' '}
            <span className="flex items-center gap-2.5">
              <span className="text-royal-gold text-[10px]">◆</span>صور وفيديو حقيقية لكل قطعة
            </span>{' '}
            <span className="flex items-center gap-2.5">
              <span className="text-royal-gold text-[10px]">◆</span>إمكانية الاستبدال والاسترجاع خلال 7 أيام
            </span>{' '}
            <span className="flex items-center gap-2.5">
              <span className="text-royal-gold text-[10px]">◆</span>الدفع نقداً عند الاستلام
            </span>
          </div>
        </div>
      </section>
      <div className="w-full max-w-[1280px] mx-auto px-6 my-16 flex items-center justify-center gap-4 twin-divider observed-section revealed">
        <div className="flex-1 space-y-[3px] twin-line-left">
          <div className="h-px bg-royal-gold/55 w-full" />
          <div className="h-px bg-royal-gold/25 w-full" />
        </div>
        <div className="diamond-center text-royal-gold flex items-center justify-center p-1.5 select-none">
          <span className="text-[14px]">◆</span>
        </div>
        <div className="flex-1 space-y-[3px] twin-line-right">
          <div className="h-px bg-royal-gold/55 w-full" />
          <div className="h-px bg-royal-gold/25 w-full" />
        </div>
      </div>
      {categories.length > 0 && (
        <section className="w-full max-w-[1360px] mx-auto px-6 lg:px-12 py-8 observed-section" id="categories-section">
          <div className="flex flex-col items-center text-center mb-14">
            <span className="font-label-md text-label-md uppercase tracking-[0.2em] text-antique-gold mb-2 block">
              مجموعات مختارة بعناية
            </span>
            <h2 className="font-headline-lg text-3xl lg:text-headline-lg font-bold text-warm-ink mb-4 block overflow-hidden py-1 lg:font-[600]">
              <span className="block line-reveal revealed">تسوّقي حسب القسم</span>
            </h2>
            <div className="w-28 space-y-[3px]">
              <div className="h-px bg-royal-gold/60 w-full" />
              <div className="h-px bg-royal-gold/30 w-full" />
            </div>
          </div>
          {/* أعمدة بعرض ثابت في صف يتوسّط الصفحة: قسمان أو ثلاثة لا تنحاز إلى طرف وتترك نصف الصف فارغاً */}
          <div className="flex flex-wrap justify-center gap-5 items-end">
            {categories.map((c, i) => {
              const arch = ARCHES[i % ARCHES.length];
              const count = products.filter((p) => p.category === c.slug).length;
              return (
                <Link
                  key={c.slug}
                  href={`/collections/${c.slug}`}
                  className="group flex flex-col items-center cursor-pointer fade-up-item revealed w-[calc((100%-1.25rem)/2)] md:w-[calc((100%-2.5rem)/3)] lg:w-[calc((100%-5rem)/5)]"
                  style={{ transitionDelay: `${60 + (i % 5) * 80}ms` }}
                >
                  <div
                    className="curtain-reveal relative w-full overflow-hidden rounded-b-xl bg-parchment shadow-[0_10px_28px_rgba(42,3,13,0.06)] group-hover:shadow-[0_16px_36px_rgba(42,3,13,0.14)] group-hover:-translate-y-1 transition-all duration-300"
                    style={{ height: arch.h, borderTopLeftRadius: arch.r, borderTopRightRadius: arch.r }}
                  >
                    <div className="absolute inset-0 bg-wine-night/10 group-hover:bg-transparent transition-colors z-10" />
                    <div
                      className="absolute inset-0 rounded-b-xl border border-royal-gold/35 pointer-events-none z-20"
                      style={{ borderTopLeftRadius: arch.r, borderTopRightRadius: arch.r }}
                    />
                    {c.image && (
                      <img
                        alt={c.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                        src={c.image}
                        loading="lazy"
                      />
                    )}
                    <div className="absolute top-4 inset-x-0 flex justify-center z-20">
                      <div className="w-7 h-7 rounded-full bg-ivory-canvas/90 backdrop-blur-sm flex items-center justify-center text-royal-gold text-[11px] opacity-0 group-hover:opacity-100 transition-opacity">
                        ◆
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 text-center">
                    <h3 className="font-headline-sm text-headline-sm font-semibold text-warm-ink group-hover:text-imperial-burgundy transition-colors">
                      {c.name}
                    </h3>
                    <p className="font-label-md text-label-md text-muted-rosewood mt-0.5">{count > 0 ? piecesCount(count) : 'قريباً'}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
      {arrivals.length > 0 && (
        <section className="w-full max-w-[1360px] mx-auto px-6 lg:px-12 pt-14 pb-28 observed-section" id="new-arrivals-section">
          <div className="flex items-end justify-between mb-10 pb-4 border-none">
            <div>
              <div className="flex items-center gap-2 mb-1.5 text-royal-gold font-label-md text-label-md">
                <span>◆</span> <span className="tracking-widest uppercase">أحدث ما وصل</span>
              </div>
              <h2 className="font-headline-lg text-headline-lg font-bold text-warm-ink block overflow-hidden py-1">
                <span className="block line-reveal revealed">وصل حديثاً</span>
              </h2>
            </div>
            <div className="flex items-center gap-4">
              <div className="hidden sm:flex items-center gap-2">
                <button
                  aria-label="السابق"
                  className="w-10 h-10 rounded-full bg-ivory-canvas border border-royal-gold/45 text-warm-ink hover:text-imperial-burgundy hover:bg-blush-surface active:scale-95 shadow-sm transition-all flex items-center justify-center cursor-pointer"
                  id="scroll-right"
                  type="button"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">chevron_right</span>
                </button>{' '}
                <button
                  aria-label="التالي"
                  className="w-10 h-10 rounded-full bg-ivory-canvas border border-royal-gold/45 text-warm-ink hover:text-imperial-burgundy hover:bg-blush-surface active:scale-95 shadow-sm transition-all flex items-center justify-center cursor-pointer"
                  id="scroll-left"
                  type="button"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">chevron_left</span>
                </button>
              </div>
              <Link
                href="/collections/all"
                className="group inline-flex items-center gap-2 px-4 py-2 rounded-lg text-imperial-burgundy font-label-lg text-label-lg hover:bg-blush-surface transition-all"
              >
                <span>عرض الكل</span>{' '}
                <span className="material-symbols-outlined text-[18px] group-hover:-translate-x-1 transition-transform" aria-hidden="true">arrow_forward</span>
              </Link>
            </div>
          </div>
          <div
            className="flex gap-6 overflow-x-auto pb-4 scrollbar-none snap-x snap-mandatory scroll-smooth -mx-6 px-6 lg:-mx-12 lg:px-12 select-none cursor-grab active:cursor-grabbing"
            id="product-rail"
          >
            {arrivals.map((p) => {
              const alt = p.gallery.find((g) => g !== p.image);
              const liked = wishlist.has(p.id);
              const badge = p.badge && p.badge !== 'soldout' ? badgeLabels[p.badge] : null;
              return (
                <div
                  key={p.id}
                  className="product-card w-[276px] lg:w-[292px] shrink-0 snap-start group flex flex-col relative transition-all duration-300 hover:-translate-y-1"
                >
                  <div className="relative w-full aspect-4/5 rounded-[16px] overflow-hidden bg-surface-container shadow-[0_8px_24px_rgba(42,3,13,0.06)] group-hover:shadow-[0_16px_36px_rgba(42,3,13,0.18)] transition-all duration-300">
                    <div className="absolute inset-0 rounded-[16px] border border-royal-gold/60 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none z-30" />
                    <Link href={`/products/${p.slug}`} aria-label={p.shortName} className="absolute inset-0 z-10" />
                    <img
                      alt={p.shortName}
                      loading="lazy"
                      decoding="async"
                      className={cn(
                        'product-thumb-src w-full h-full object-cover transition-all duration-400 ease-out group-hover:scale-105',
                        alt && 'group-hover:opacity-0',
                      )}
                      src={p.image}
                    />
                    {alt && (
                      <img
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 scale-100 group-hover:scale-105 transition-all duration-400 ease-out pointer-events-none"
                        src={alt}
                      />
                    )}
                    <div className="absolute top-3.5 inset-x-3.5 flex items-center justify-between z-20">
                      {badge ? (
                        <span className="px-2.5 py-1 rounded-full bg-champagne-gold/90 text-antique-gold font-label-sm text-label-sm font-semibold tracking-wide backdrop-blur-sm">
                          {badge}
                        </span>
                      ) : (
                        <span />
                      )}
                      <button
                        aria-label={liked ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                        aria-pressed={liked}
                        onClick={() => wishlist.toggle(p.id)}
                        className={cn(
                          'w-9 h-9 rounded-full bg-ivory-canvas/90 backdrop-blur-sm flex items-center justify-center text-warm-ink hover:text-imperial-burgundy hover:bg-blush-surface transition-opacity duration-300 shadow-sm',
                          liked ? 'opacity-100 text-imperial-burgundy' : 'opacity-0 group-hover:opacity-100',
                        )}
                        type="button"
                      >
                        <Icon name="favorite" fill={liked} className="text-[18px]" />
                      </button>
                    </div>
                    {p.stock > 0 && (
                      <div className="absolute inset-x-0 bottom-0 p-3 bg-linear-to-t from-wine-night/95 via-wine-night/70 to-transparent translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] z-20">
                        <button
                          className="btn-sweep w-full py-2.5 px-4 rounded-xl bg-imperial-burgundy text-ivory-canvas flex items-center justify-center gap-2 font-label-md text-label-md font-medium hover:bg-burgundy-600 active:scale-[0.98] transition-all shadow-lg add-to-cart-trigger border border-royal-gold/30"
                          data-name={p.shortName}
                          type="button"
                        >
                          <Icon name="shopping_bag" className="text-[18px] text-champagne-gold" /> <span>أضف إلى السلة</span>
                        </button>
                      </div>
                    )}
                  </div>
                  <Link href={`/products/${p.slug}`} className="mt-4 flex flex-col">
                    <span className="font-label-sm text-label-sm text-antique-gold mb-1 truncate">{p.metal}</span>
                    <h3 className="font-body-md text-body-md font-medium text-warm-ink group-hover:text-imperial-burgundy transition-colors truncate">
                      {p.shortName}
                    </h3>
                    <div className="mt-2 flex items-baseline gap-1.5">
                      <span className="font-label-lg text-label-lg font-bold text-imperial-burgundy tracking-tight tabular-nums">
                        {formatNumber(p.price)}
                      </span>{' '}
                      <span className="font-label-sm text-label-sm text-muted-rosewood">د.ع</span>
                      {p.oldPrice && p.oldPrice > p.price && (
                        <span className="font-label-sm text-label-sm text-muted-rosewood line-through tabular-nums">
                          {formatNumber(p.oldPrice)}
                        </span>
                      )}
                    </div>
                  </Link>
                </div>
              );
            })}
          </div>
          <div className="mt-8 w-full max-w-md mx-auto h-[2px] bg-royal-gold/20 rounded-full overflow-hidden">
            <div
              className="h-full bg-royal-gold rounded-full transition-[width] duration-150 ease-out"
              id="rail-progress-indicator"
              style={{ width: '20%' }}
            />
          </div>
        </section>
      )}
    </>
  );
}
