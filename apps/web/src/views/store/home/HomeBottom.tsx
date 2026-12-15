'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { WhatsAppLink } from '@/components/common/WhatsAppLink';
import { FaqCard } from '@/components/store/FaqCard';
import { useCatalog } from '@/data/catalog';
import { faqGroups, type FaqItem } from '@/data/faq';
import { useContactLinks } from '@/lib/contact';
import { useUi } from '@/state/ui';

const HOME_FAQ = ['كم يستغرق التوصيل؟', 'ما طرق الدفع المتاحة؟', 'ما سياسة الاستبدال؟', 'ما خامة القطع؟', 'كيف أتابع طلبي؟'];
/**
 * Stitch screen c8769d51f665466bab2e6492fdc38a79
 * «IRIS | آيريس — الصفحة الرئيسية (الجزء السفلي)»
 * Exported from the Stitch design; maintained by hand since.
 */
/** روابط قسم المساعدة: إنستغرام من الإعدادات (إن وُجد) + مساعد الأسئلة الفوري. */
function HelpLinks({ className }: { className: string }) {
  const contact = useContactLinks();
  const { toggleChat } = useUi();
  return (
    <>
      {contact.instagram && (
        <a className={className} href={contact.instagram} target="_blank" rel="noreferrer">
          <span className="material-symbols-outlined text-xl" aria-hidden="true">photo_camera</span>
          <span className="font-label-lg text-label-lg font-medium">إنستغرام آيريس</span>
        </a>
      )}
      <button className={className} onClick={toggleChat} type="button">
        <span className="material-symbols-outlined text-xl" aria-hidden="true">forum</span>
        <span className="font-label-lg text-label-lg font-medium">أسئلة سريعة</span>
      </button>
    </>
  );
}

function HomeFaq() {
  const { settings } = useCatalog();
  const items = useMemo(() => {
    const all = faqGroups(settings).flatMap((g) => g.items);
    return HOME_FAQ.map((q) => all.find((i) => i.q === q)).filter((i): i is FaqItem => Boolean(i));
  }, [settings]);
  return (
    <section className="w-full bg-blush-surface py-space-3xl relative">
      <div className="max-w-7xl mx-auto px-gutter">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-2xl">
          <div className="lg:col-span-4 space-y-space-md">
            <div className="inline-flex items-center gap-space-xs text-antique-gold font-label-md text-label-md">
              <span className="material-symbols-outlined text-base" aria-hidden="true">help_outline</span> <span>الاستفسارات المتكررة</span>
            </div>
            <h2 className="font-headline-xl text-headline-xl text-primary font-bold">أسئلة شائعة</h2>
            <div className="flex items-center gap-1.5">
              <div className="w-12 h-0.5 bg-hairline-burgundy" />
              <div className="w-4 h-0.5 bg-royal-gold" />
            </div>
            <p className="font-body-lg text-body-lg text-on-surface-variant leading-relaxed">
              أهم ما تحتاجين معرفته عن التوصيل والدفع والاستبدال قبل الطلب.
            </p>
            <div className="pt-space-md">
              <Link
                href="/faq"
                className="inline-flex items-center justify-between gap-space-md px-space-lg py-space-md rounded-xl bg-imperial-burgundy text-surface hover:bg-burgundy-600 transition-all shadow-md group"
              >
                <span className="font-label-lg text-label-lg font-semibold">كل الأسئلة الشائعة</span>
                <span className="material-symbols-outlined text-lg transition-transform group-hover:-translate-x-1" aria-hidden="true">west</span>
              </Link>
            </div>
            <div className="pt-space-lg flex items-center gap-space-sm text-muted-rosewood font-body-sm text-body-sm">
              <span className="material-symbols-outlined text-royal-gold text-xl" aria-hidden="true">support_agent</span>
              <span>نرد على رسائلكِ في إنستغرام وواتساب</span>
            </div>
          </div>
          <div className="lg:col-span-8 space-y-space-sm">
            {items.map((item, i) => (
              <FaqCard key={item.q} item={item} defaultOpen={i === 0} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function HomeBottom() {
  return (
    <>
      <section className="w-full bg-ivory-canvas py-space-3xl relative overflow-hidden select-none">
        <div className="max-w-5xl mx-auto px-gutter text-center relative z-10">
          <div className="flex items-center justify-center gap-space-sm mb-space-lg">
            <span className="w-12 h-px bg-hairline-burgundy" />{' '}
            <span className="font-label-sm text-label-sm text-antique-gold tracking-widest uppercase">شعارنا</span>{' '}
            <span className="w-12 h-px bg-hairline-burgundy" />
          </div>
          <blockquote className="font-headline-xl text-headline-xl md:font-display-lg md:text-display-lg tracking-normal leading-relaxed text-balance md:leading-[1.25]">
            <span className="text-muted-rosewood/60 transition-colors duration-500 hover:text-warm-ink">«التفاصيل</span>{' '}
            <span className="text-muted-rosewood/80 transition-colors duration-500 hover:text-warm-ink">الصغيرة</span>{' '}
            <br className="hidden sm:inline" /> <span className="text-warm-ink">هي التي</span>{' '}
            <span className="text-warm-ink font-semibold">تصنع الفرق.»</span>
          </blockquote>
          <div className="mt-space-xl flex items-center justify-center gap-space-md">
            <div className="w-20 h-px bg-hairline-burgundy" />
            <div className="relative flex items-center justify-center">
              <span
                className="material-symbols-outlined text-royal-gold text-lg animate-pulse"
                style={{ fontVariationSettings: "'FILL' 1" }}
               aria-hidden="true">
                diamond
              </span>
            </div>
            <div className="w-20 h-px bg-hairline-burgundy" />
          </div>
        </div>
        <div className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-rose-mist/30 blur-3xl pointer-events-none" />
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-champagne-gold/20 blur-3xl pointer-events-none" />
      </section>
      <section className="w-full bg-deep-oxblood text-champagne-gold overflow-hidden relative shadow-md">
        <div className="py-space-md flex items-center whitespace-nowrap group cursor-default">
          <div
            className="flex items-center gap-space-xl text-label-lg font-label-lg tracking-wide animate-[marquee_28s_linear_infinite] group-hover:[animation-play-state:paused]"
            style={{ willChange: 'transform' }}
          >
            <span className="inline-flex items-center gap-space-md">
              <span>توصيل لجميع المحافظات</span> <span className="text-royal-gold text-xs">◆</span>
            </span>{' '}
            <span className="inline-flex items-center gap-space-md">
              <span>الدفع عند الاستلام</span> <span className="text-royal-gold text-xs">◆</span>
            </span>{' '}
            <span className="inline-flex items-center gap-space-md">
              <span>صور وفيديو حقيقية</span> <span className="text-royal-gold text-xs">◆</span>
            </span>{' '}
            <span className="inline-flex items-center gap-space-md">
              <span>استبدال خلال 7 أيام</span> <span className="text-royal-gold text-xs">◆</span>
            </span>{' '}
            <span className="inline-flex items-center gap-space-md">
              <span>تواصل عبر إنستغرام وواتساب</span> <span className="text-royal-gold text-xs">◆</span>
            </span>{' '}
            <span className="inline-flex items-center gap-space-md">
              <span>طلاء ثابت وستانلس ستيل</span> <span className="text-royal-gold text-xs">◆</span>
            </span>
            <span className="inline-flex items-center gap-space-md">
              <span>توصيل لجميع المحافظات</span> <span className="text-royal-gold text-xs">◆</span>
            </span>{' '}
            <span className="inline-flex items-center gap-space-md">
              <span>الدفع عند الاستلام</span> <span className="text-royal-gold text-xs">◆</span>
            </span>{' '}
            <span className="inline-flex items-center gap-space-md">
              <span>صور وفيديو حقيقية</span> <span className="text-royal-gold text-xs">◆</span>
            </span>{' '}
            <span className="inline-flex items-center gap-space-md">
              <span>استبدال خلال 7 أيام</span> <span className="text-royal-gold text-xs">◆</span>
            </span>{' '}
            <span className="inline-flex items-center gap-space-md">
              <span>تواصل عبر إنستغرام وواتساب</span> <span className="text-royal-gold text-xs">◆</span>
            </span>{' '}
            <span className="inline-flex items-center gap-space-md">
              <span>طلاء ثابت وستانلس ستيل</span> <span className="text-royal-gold text-xs">◆</span>
            </span>
          </div>
        </div>
      </section>
      <section className="w-full bg-parchment py-space-3xl relative">
        <div className="max-w-7xl mx-auto px-gutter">
          <div className="text-center max-w-2xl mx-auto mb-space-2xl">
            <span className="font-label-sm text-label-sm text-antique-gold tracking-widest block mb-space-xs uppercase">طلب سهل وواضح</span>
            <h2 className="font-headline-xl text-headline-xl text-primary font-bold mb-space-sm">كيف تطلبين قطعتكِ المفضلة</h2>
            <div className="flex items-center justify-center gap-space-xs my-space-sm">
              <div className="w-16 h-px bg-royal-gold/60" />
              <span className="text-royal-gold text-xs">◆</span>
              <div className="w-16 h-px bg-royal-gold/60" />
            </div>
            <p className="font-body-md text-body-md text-on-surface-variant">خطوات بسيطة من اختيار القطعة حتى وصولها إلى باب بيتكِ.</p>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-xl items-center">
            <div className="lg:col-span-5 flex flex-col items-center">
              <div className="relative w-full max-w-md bg-surface-container-lowest p-space-sm rounded-t-[140px] rounded-b-2xl shadow-xl transition-transform duration-500 hover:-translate-y-1">
                <div className="absolute top-4 right-4 text-royal-gold opacity-75 select-none pointer-events-none">
                  <span className="material-symbols-outlined text-sm" aria-hidden="true">filter_vintage</span>
                </div>
                <div className="absolute top-4 left-4 text-royal-gold opacity-75 select-none pointer-events-none">
                  <span className="material-symbols-outlined text-sm" aria-hidden="true">filter_vintage</span>
                </div>
                <div className="relative w-full aspect-4/5 rounded-t-[130px] rounded-b-xl overflow-hidden bg-wine-night shadow-inner">
                  <img
                    alt="قلادة الأمنيات 11:11"
                    className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                    src="/images/instagram/wish-11-11-box.jpg"
                  />
                  <div className="absolute inset-0 bg-linear-to-t from-wine-night/80 via-transparent to-transparent pointer-events-none" />
                  <div className="absolute top-6 left-6 bg-wine-night/85 backdrop-blur-md px-space-sm py-1 rounded-full flex items-center gap-space-xs text-champagne-gold">
                    <span className="material-symbols-outlined text-xs text-royal-gold" aria-hidden="true">verified</span>{' '}
                    <span className="font-label-sm text-label-sm tracking-widest font-mono">01 / 04</span>
                  </div>
                  <div className="absolute bottom-4 right-4 left-4 text-center">
                    <p className="font-headline-sm text-headline-sm text-champagne-gold font-medium drop-shadow-xs">صور حقيقية من قطعنا</p>
                    <p className="font-label-sm text-label-sm text-rose-mist/90 mt-0.5">صور وفيديو من القطع نفسها</p>
                  </div>
                </div>
                <div className="py-space-sm px-space-md text-center flex items-center justify-between text-on-surface-variant font-label-sm text-label-sm">
                  <span className="flex items-center gap-1 text-antique-gold">
                    <span className="material-symbols-outlined text-sm" aria-hidden="true">auto_awesome</span> <span>آيريس ستور</span>
                  </span>{' '}
                  <span className="text-muted-rosewood">إكسسوارات</span>
                </div>
              </div>
            </div>
            <div className="lg:col-span-7 relative">
              <div className="absolute top-6 bottom-6 right-6 w-0.5 bg-hairline-gold hidden md:block" />
              <div className="space-y-space-lg">
                <div className="relative flex items-start gap-space-lg group">
                  <div className="relative z-10 w-12 h-12 rounded-full bg-imperial-burgundy text-champagne-gold flex items-center justify-center shadow-md shrink-0 transition-transform group-hover:scale-110">
                    <span className="material-symbols-outlined text-xl" aria-hidden="true">diamond</span>
                  </div>
                  <div className="bg-surface-container-lowest/80 backdrop-blur-sm p-space-md rounded-xl grow shadow-sm transition-all group-hover:shadow-md group-hover:bg-surface-container-lowest">
                    <div className="flex items-baseline justify-between mb-1">
                      <h3 className="font-headline-sm text-headline-sm text-primary font-bold">اختر قطعتك</h3>
                      <span className="font-label-sm text-label-sm font-semibold text-royal-gold bg-blush-surface px-2.5 py-0.5 rounded-full">
                        خطوة 1
                      </span>
                    </div>
                    <p className="font-body-md text-body-md text-on-surface-variant">
                      تصفحي القطع وشاهدي صورها وفيديوهاتها؛ الخامة والسعر مكتوبان في صفحة كل قطعة.
                    </p>
                  </div>
                </div>
                <div className="relative flex items-start gap-space-lg group">
                  <div className="relative z-10 w-12 h-12 rounded-full bg-surface-container-high text-primary flex items-center justify-center shadow-md shrink-0 transition-transform group-hover:scale-110 group-hover:bg-imperial-burgundy group-hover:text-champagne-gold">
                    <span className="material-symbols-outlined text-xl" aria-hidden="true">touch_app</span>
                  </div>
                  <div className="bg-surface-container-lowest/80 backdrop-blur-sm p-space-md rounded-xl grow shadow-sm transition-all group-hover:shadow-md group-hover:bg-surface-container-lowest">
                    <div className="flex items-baseline justify-between mb-1">
                      <h3 className="font-headline-sm text-headline-sm text-primary font-bold">اطلب عبر الموقع أو واتساب أو إنستغرام</h3>
                      <span className="font-label-sm text-label-sm font-semibold text-royal-gold bg-blush-surface px-2.5 py-0.5 rounded-full">
                        خطوة 2
                      </span>
                    </div>
                    <p className="font-body-md text-body-md text-on-surface-variant">
                      اطلبي مباشرة من السلة، أو راسلينا لنساعدكِ في اختيار القطعة والمقاس.
                    </p>
                  </div>
                </div>
                <div className="relative flex items-start gap-space-lg group">
                  <div className="relative z-10 w-12 h-12 rounded-full bg-surface-container-high text-primary flex items-center justify-center shadow-md shrink-0 transition-transform group-hover:scale-110 group-hover:bg-imperial-burgundy group-hover:text-champagne-gold">
                    <span className="material-symbols-outlined text-xl" aria-hidden="true">contact_support</span>
                  </div>
                  <div className="bg-surface-container-lowest/80 backdrop-blur-sm p-space-md rounded-xl grow shadow-sm transition-all group-hover:shadow-md group-hover:bg-surface-container-lowest">
                    <div className="flex items-baseline justify-between mb-1">
                      <h3 className="font-headline-sm text-headline-sm text-primary font-bold">نؤكد طلبك معك</h3>
                      <span className="font-label-sm text-label-sm font-semibold text-royal-gold bg-blush-surface px-2.5 py-0.5 rounded-full">
                        خطوة 3
                      </span>
                    </div>
                    <p className="font-body-md text-body-md text-on-surface-variant">نتصل بكِ لتأكيد الطلب والمقاس وعنوان التوصيل.</p>
                  </div>
                </div>
                <div className="relative flex items-start gap-space-lg group">
                  <div className="relative z-10 w-12 h-12 rounded-full bg-surface-container-high text-primary flex items-center justify-center shadow-md shrink-0 transition-transform group-hover:scale-110 group-hover:bg-imperial-burgundy group-hover:text-champagne-gold">
                    <span className="material-symbols-outlined text-xl" aria-hidden="true">local_shipping</span>
                  </div>
                  <div className="bg-surface-container-lowest/80 backdrop-blur-sm p-space-md rounded-xl grow shadow-sm transition-all group-hover:shadow-md group-hover:bg-surface-container-lowest">
                    <div className="flex items-baseline justify-between mb-1">
                      <h3 className="font-headline-sm text-headline-sm text-primary font-bold">يصلك الطلب إلى باب بيتك</h3>
                      <span className="font-label-sm text-label-sm font-semibold text-royal-gold bg-blush-surface px-2.5 py-0.5 rounded-full">
                        خطوة 4
                      </span>
                    </div>
                    <p className="font-body-md text-body-md text-on-surface-variant">توصيل لجميع المحافظات، والدفع عند الاستلام.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <HomeFaq />
      <section className="w-full bg-burgundy-800 text-ivory-canvas py-space-3xl relative overflow-hidden">
        <div className="max-w-4xl mx-auto px-gutter text-center relative z-10">
          <div className="w-12 h-12 mx-auto rounded-full bg-deep-oxblood flex items-center justify-center text-champagne-gold mb-space-md shadow-lg">
            <span className="material-symbols-outlined text-2xl" aria-hidden="true">call_quality</span>
          </div>
          <h2 className="font-headline-xl text-headline-xl font-bold text-surface mb-space-xs">هل تحتاجين مساعدة في الاختيار؟</h2>
          <p className="font-body-lg text-body-lg text-champagne-gold/90 max-w-2xl mx-auto mb-space-xl leading-relaxed">
            راسلينا ونساعدكِ في اختيار الهدية المناسبة ومعرفة المقاس الأنسب.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-space-md">
            <WhatsAppLink className="inline-flex items-center gap-space-sm px-space-xl py-space-sm rounded-full bg-linear-to-r from-royal-gold via-champagne-gold to-royal-gold text-wine-night shadow-lg hover:shadow-xl hover:scale-105 transition-all duration-300">
              <span className="material-symbols-outlined text-xl" aria-hidden="true">chat</span>{' '}
              <span className="font-label-lg text-label-lg font-bold">محادثة عبر واتساب</span>
            </WhatsAppLink>
            <HelpLinks className="inline-flex items-center gap-space-sm px-space-lg py-space-sm rounded-full bg-deep-oxblood/80 text-champagne-gold hover:bg-deep-oxblood hover:scale-105 transition-all duration-300" />
          </div>
        </div>
      </section>
    </>
  );
}
