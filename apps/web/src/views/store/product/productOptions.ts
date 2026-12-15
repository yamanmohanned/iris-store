import type { Product, ProductContent } from '@iris/shared';

/**
 * منطق خيارات المنتج المشترك بين صفحة الديسكتوب (`ProductView`) وصفحة الموبايل
 * (`ProductMobile`): المعادن المتاحة، المقاس الافتراضي، والمحتوى الافتراضي.
 */

export const METAL_STYLES: Record<string, { label: string; gradient: string }> = {
  gold: { label: 'ذهبي', gradient: 'from-antique-gold via-champagne-gold to-yellow-200' },
  white: { label: 'أبيض', gradient: 'from-slate-300 via-white to-slate-200' },
  rose: { label: 'وردي (روز)', gradient: 'from-rose-300 via-rose-100 to-amber-100' },
  silver: { label: 'فضي', gradient: 'from-slate-400 via-slate-100 to-slate-300' },
  black: { label: 'أسود', gradient: 'from-neutral-700 via-neutral-500 to-neutral-800' },
};

export interface MetalOption {
  key: string;
  label: string;
  gradient: string;
  /** درجة لون أضافه المالك (بدل التدرّج الجاهز) */
  color?: string;
}

/** خلفية دائرة اللون: التدرّج الجاهز عبر الأصناف، واللون المخصص عبر style. */
export function swatchStyle(m: MetalOption) {
  return m.color
    ? { backgroundColor: m.color, backgroundImage: 'linear-gradient(135deg, rgba(255,255,255,0.45), rgba(255,255,255,0) 60%)' }
    : undefined;
}

export function metalOptionsFor(p: Product): MetalOption[] {
  const keys = p.swatches?.length ? p.swatches : [];
  const list: MetalOption[] = [
    ...keys.map((k) => ({ key: k, ...METAL_STYLES[k] })),
    ...(p.customColors ?? []).map((c) => ({ key: `custom:${c.name}`, label: c.name, gradient: '', color: c.hex })),
  ];
  // بلا ألوان محددة: تُعرض خامة القطعة نفسها
  if (!list.length) return [{ key: 'gold', label: p.metal, gradient: METAL_STYLES.gold.gradient }];
  return list.map((m, i) => (i === 0 ? { ...m, label: p.metal.includes('أبيض') && m.key === 'white' ? p.metal : m.label } : m));
}

/** «بقيت قطعة واحدة / قطعتان / 3 قطع فقط» بصيغة العدد العربية الصحيحة. */
export function remainingText(stock: number): string {
  if (stock === 1) return 'بقيت قطعة واحدة فقط';
  if (stock === 2) return 'بقيت قطعتان فقط';
  return `بقيت ${stock} قطع فقط`;
}

/** المقاس المختار مبدئياً: «الأكثر طلباً» إن توفّر، وإلا أول مقاس غير منتهٍ. */
export function defaultSizeFor(p: Product): string | undefined {
  const size = p.sizes?.find((s) => !s.soldOut && s.note?.includes('الأكثر')) ?? p.sizes?.find((s) => !s.soldOut);
  return size?.label;
}

export function genericContent(p: Product): ProductContent {
  // بلا وصف من المالك: ما نعرفه فعلاً عن القطعة فقط (لا وعود إضافية)
  return {
    description: [p.summary || p.name, ...(p.metal ? [`الخامة: ${p.metal}.`] : [])],
    specs: [...(p.metal ? [{ label: 'الخامة', value: p.metal }] : []), { label: 'رقم القطعة', value: p.sku }],
  };
}

/** عنوان خيار الحجم حسب القسم (طول السلسلة، مقاس الخاتم…). */
export const SIZE_TITLES: Record<string, string> = {
  necklaces: 'طول السلسلة',
  rings: 'مقاس الخاتم',
  bracelets: 'مقاس السوار',
  earrings: 'المقاس',
  gifts: 'الخيار',
};

export const sizeTitle = (category: string): string => SIZE_TITLES[category] ?? 'المقاس';

/** نص الخيارات المختارة لسطر سلة: «اللون: ذهبي · طول السلسلة: 45 سم». */
export function optionsText(category: string, options?: { metal?: string; size?: string }): string {
  return [options?.metal ? `اللون: ${options.metal}` : '', options?.size ? `${sizeTitle(category)}: ${options.size}` : '']
    .filter(Boolean)
    .join(' · ');
}
