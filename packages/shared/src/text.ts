const stripMarks = (s: string) => s.replace(/[ً-ٰٟ]/g, '').replace(/\s+/g, ' ').trim();

export { stripMarks };

/**
 * توحيد الكتابة العربية للبحث: بلا تشكيل، والهمزات (أ إ آ) ألفاً، والتاء المربوطة هاءً، والألف المقصورة ياءً.
 * فتجد «اساور» الأساورَ و«قلاده» القلادةَ و«لولو» اللؤلؤَ.
 */
export function normalizeArabic(s: string): string {
  return stripMarks(s)
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ـ/g, '');
}

/** معرّف رابط من الاسم: حروف عربية/لاتينية وأرقام وشرطات (يطابق تحقق الخادم). */
export function slugify(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[ً-ٰٟـ]/g, '') // التشكيل والتطويل
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'item'
  );
}

/** يضيف -2، -3… حتى يصبح المعرّف فريداً. */
export function uniqueSlug(base: string, taken: Iterable<string>, self?: string): string {
  const used = new Set(taken);
  if (self) used.delete(self);
  let slug = base;
  for (let i = 2; used.has(slug); i++) slug = `${base}-${i}`;
  return slug;
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
