/**
 * Catalog cleaning and permission-aware merge — a line-by-line port of PHP
 * `iris_clean_catalog`, `iris_clean_content`, `iris_clean_settings`, `iris_clean_branding`,
 * `iris_clean_font` and `iris_merge_for_permissions` (server/api/index.php).
 */
import { allows } from '../auth/permissions.js';
import type { Permissions } from '../auth/auth.types.js';
import { fail, type Json } from '../common/fail.js';
import { asciiUpper, empty, int, isArr, mediaUrl, phpInt, slug, str } from '../common/validators.js';
import type { Catalog } from './catalog.types.js';

const BADGES = ['new', 'sale', 'exclusive', 'bestseller', 'limited', 'soldout'];
const SWATCH_KEYS = ['gold', 'white', 'rose', 'silver', 'black'];
const FONT_PRESETS = ['plex', 'messiri', 'cairo', 'tajawal', 'almarai'];
const FONT_FILE = /^\/uploads\/fonts\/[a-f0-9]{20}\.(woff2|woff|ttf|otf)$/;

export interface Defaults {
  shippingFee: number;
  freeShippingThreshold: number;
}

/** Values of a decoded JSON array *or* object (PHP arrays are both). */
const items = (v: unknown): unknown[] => (Array.isArray(v) ? v : isArr(v) ? Object.values(v) : []);
const get = (o: unknown, k: string): unknown => (isArr(o) ? (o as Json)[k] : undefined);

function cleanContent(c: Json, label: string): Json {
  const out: Json = { description: [], specs: [] };
  if (isArr(c.description)) {
    for (const para of items(c.description).slice(0, 10)) {
      const p = str(para, 3000, false, `وصف ${label}`);
      if (p !== '') out.description.push(p);
    }
  }
  if (isArr(c.specs)) {
    for (const spec of items(c.specs).slice(0, 40)) {
      if (!isArr(spec)) continue;
      const l = str(get(spec, 'label'), 120);
      const v = str(get(spec, 'value'), 300);
      if (l !== '' && v !== '') out.specs.push({ label: l, value: v });
    }
  }
  if (isArr(c.story)) {
    const story: Json = {};
    for (const [k, max] of Object.entries({ eyebrow: 120, title: 200, body: 3000, hallmarkTitle: 120, hallmarkNumber: 60 })) story[k] = str(get(c.story, k), max);
    out.story = story;
  }
  if (isArr(c.certificate)) {
    const cert: Json = {};
    for (const [k, max] of Object.entries({ title: 120, note: 300, badge: 60 })) cert[k] = str(get(c.certificate, k), max);
    out.certificate = cert;
  }
  return out;
}

function cleanFont(f: unknown, label: string): Json | null {
  if (!isArr(f)) return null;
  const font = f as Json;
  if ('preset' in font) {
    if (!FONT_PRESETS.includes(font.preset as string)) fail(`${label}: الخط غير معروف.`);
    return { preset: font.preset };
  }
  const out: Json = {
    name: str(font.name, 60, true, `اسم ${label}`),
    regular: str(font.regular, 200, true, `ملف ${label}`),
  };
  if (!FONT_FILE.test(out.regular)) fail(`${label}: ملف الخط غير صالح. ارفعه من صفحة الهوية.`);
  const bold = str(font.bold, 200);
  if (bold !== '') {
    if (!FONT_FILE.test(bold)) fail(`${label}: ملف الخط العريض غير صالح.`);
    out.bold = bold;
  }
  return out;
}

function cleanBranding(b: unknown): Json | null {
  if (!isArr(b)) return null;
  const src = b as Json;
  const out: Json = {};
  const logo = mediaUrl(src.logo, 'الشعار');
  if (logo !== '') out.logo = logo;
  const logoDark = mediaUrl(src.logoDark, 'شعار الخلفيات الداكنة');
  if (logoDark !== '') out.logoDark = logoDark;
  if (!empty(src.logoTint)) out.logoTint = true;
  if (src.showWordmark === false) out.showWordmark = false;
  for (const [key, label] of [['bodyFont', 'خط النصوص'], ['headingFont', 'خط العناوين']] as const) {
    const font = cleanFont(src[key], label);
    if (font) out[key] = font;
  }
  return Object.keys(out).length ? out : null;
}

export function cleanSettings(s: Json, defaults: Defaults): Json {
  const coupons: Json = {};
  if (isArr(s.coupons)) {
    const entries = Array.isArray(s.coupons) ? Object.entries(s.coupons) : Object.entries(s.coupons as Json);
    for (const [rawCode, c] of entries.slice(0, 100)) {
      const code = asciiUpper(rawCode.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''));
      if (!/^[A-Z0-9_-]{2,24}$/.test(code) || !isArr(c)) fail(`رمز القسيمة «${code}» غير صالح (حروف إنجليزية وأرقام فقط).`);
      coupons[code] = {
        percent: int(get(c, 'percent') ?? 0, 1, 90, `نسبة القسيمة ${code}`),
        label: str(get(c, 'label'), 80, false, 'وصف القسيمة'),
      };
    }
  }
  const whatsapp = String(typeof s.whatsapp === 'string' || typeof s.whatsapp === 'number' ? s.whatsapp : '').replace(/\D+/g, '');
  if (whatsapp.length > 15) fail('رقم واتساب غير صالح.');
  // Instagram handle without "@"
  const instagram = String(typeof s.instagram === 'string' || typeof s.instagram === 'number' ? s.instagram : '')
    .replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '')
    .replace(/^@+/, '');
  if (instagram !== '' && !/^[A-Za-z0-9._]{1,30}$/.test(instagram)) fail('اسم حساب إنستغرام غير صالح.');
  const out: Json = {
    shippingFee: int(s.shippingFee ?? defaults.shippingFee, 0, 10_000_000, 'أجور التوصيل'),
    freeShippingThreshold: int(s.freeShippingThreshold ?? defaults.freeShippingThreshold, 0, 1_000_000_000, 'حد التوصيل المجاني'),
    coupons,
    whatsapp,
    instagram,
    heroImage: mediaUrl(s.heroImage, 'صورة الغلاف'),
  };
  const branding = cleanBranding(s.branding);
  if (branding) out.branding = branding;
  return out;
}

function cleanCategories(input: unknown): { list: Json[]; slugs: Set<string> } {
  const categories = isArr(input) ? items(input) : [];
  if (categories.length > 200) fail('عدد الأقسام أكبر من المسموح (200).');
  const slugs = new Set<string>();
  const list = categories.map((c, i) => {
    if (!isArr(c)) fail('بيانات قسم غير صالحة.');
    const cat = c as Json;
    const label = `القسم رقم ${i + 1}`;
    const s = slug(cat.slug ?? '', `معرّف ${label}`);
    if (slugs.has(s)) fail(`معرّف القسم «${s}» مكرر.`);
    slugs.add(s);
    const name = str(cat.name, 80, true, `اسم ${label}`);
    const out: Json = {
      slug: s,
      name,
      title: str(cat.title !== undefined && cat.title !== null && cat.title !== '' ? cat.title : name, 120, true, `عنوان ${label}`),
      description: str(cat.description, 1500, false, `وصف ${label}`),
      image: mediaUrl(cat.image, `صورة ${label}`),
    };
    const unit = str(cat.unit, 40);
    if (unit !== '') out.unit = unit;
    if (!empty(cat.hidden)) out.hidden = true;
    return out;
  });
  return { list, slugs };
}

function cleanProduct(p: Json, i: number, slugs: Set<string>, ids: Set<string>, productSlugs: Set<string>): Json {
  const name = str(p.name, 200, true, `اسم المنتج رقم ${i + 1}`);
  const label = `المنتج «${name}»`;
  const id = str(p.id, 64, true, `معرّف ${label}`);
  if (!/^[A-Za-z0-9_-]+$/.test(id) || ids.has(id)) fail(`معرّف ${label} غير صالح أو مكرر.`);
  ids.add(id);
  const s = slug(p.slug ?? '', `رابط ${label}`);
  if (productSlugs.has(s)) fail(`رابط ${label} مكرر مع منتج آخر.`);
  productSlugs.add(s);
  const category = str(p.category, 120, true, `قسم ${label}`);
  if (!slugs.has(category)) fail(`قسم ${label} غير موجود.`);
  const image = mediaUrl(p.image, `صورة ${label}`);
  const gallery: string[] = [];
  if (isArr(p.gallery)) {
    for (const g of items(p.gallery).slice(0, 12)) {
      const url = mediaUrl(g, `صورة ${label}`);
      if (url !== '') gallery.push(url);
    }
  }
  if (!gallery.length && image !== '') gallery.push(image);

  const out: Json = {
    id,
    slug: s,
    sku: str(p.sku, 40, false, `رمز ${label}`),
    name,
    shortName: str(p.shortName !== undefined && p.shortName !== null && p.shortName !== '' ? p.shortName : name, 120, true, `الاسم المختصر لـ${label}`),
    category,
    summary: str(p.summary, 500, false, `وصف ${label}`),
    metal: str(p.metal, 120, false, `خامة ${label}`),
    price: int(p.price ?? 0, 0, 1_000_000_000, `سعر ${label}`),
    stock: int(p.stock ?? 0, 0, 1_000_000, `كمية ${label}`),
    image,
    gallery,
  };
  if (p.oldPrice !== undefined && p.oldPrice !== null && p.oldPrice !== '' && phpInt(p.oldPrice) > 0) {
    out.oldPrice = int(p.oldPrice, 0, 1_000_000_000, `السعر القديم لـ${label}`);
  }
  if (!empty(p.badge) && BADGES.includes(p.badge)) out.badge = p.badge;
  if (isArr(p.swatches)) {
    const sw = [...new Set(items(p.swatches).filter((x): x is string => (typeof x === 'string' || typeof x === 'number') && SWATCH_KEYS.includes(String(x))).map(String))];
    if (sw.length) out.swatches = sw;
  }
  if (isArr(p.customColors)) {
    const colors = new Map<string, string>(); // later duplicates overwrite in place, like a PHP array keyed by name
    for (const c of items(p.customColors).slice(0, 12)) {
      if (!isArr(c)) continue;
      const cname = str(get(c, 'name'), 30, true, `اسم لون ${label}`);
      const hexRaw = get(c, 'hex');
      const hex = typeof hexRaw === 'string' ? hexRaw.replace(/[A-Z]/g, (ch) => ch.toLowerCase()) : '';
      if (!/^#[0-9a-f]{6}$/.test(hex)) fail(`درجة اللون «${cname}» في ${label} غير صالحة.`);
      colors.set(cname, hex);
    }
    if (colors.size) out.customColors = [...colors].map(([n, hex]) => ({ name: n, hex }));
  }
  if (isArr(p.sizes)) {
    const sizes: Json[] = [];
    for (const sz of items(p.sizes).slice(0, 30)) {
      if (!isArr(sz)) continue;
      const size: Json = { label: str(get(sz, 'label'), 40, true, `مقاس ${label}`) };
      const note = str(get(sz, 'note'), 80);
      if (note !== '') size.note = note;
      if (!empty(get(sz, 'soldOut'))) size.soldOut = true;
      sizes.push(size);
    }
    if (sizes.length) out.sizes = sizes;
  }
  if (isArr(p.tags)) {
    const tags: string[] = [];
    for (const t of items(p.tags).slice(0, 20)) {
      const tag = str(t, 40);
      if (tag !== '') tags.push(tag);
    }
    if (tags.length) out.tags = tags;
  }
  if (isArr(p.videos)) {
    const videos: string[] = [];
    for (const v of items(p.videos).slice(0, 3)) {
      const url = mediaUrl(v, `فيديو ${label}`);
      if (url !== '') videos.push(url);
    }
    if (videos.length) out.videos = videos;
  }
  const source = str(p.source, 80);
  if (source !== '') {
    if (!/^ig:[A-Za-z0-9_]+$/.test(source)) fail(`مصدر ${label} غير صالح.`);
    out.source = source;
    const sourceUrl = mediaUrl(p.sourceUrl, `رابط مصدر ${label}`);
    if (sourceUrl !== '') out.sourceUrl = sourceUrl;
  }
  if (!empty(p.hidden)) out.hidden = true;
  if (isArr(p.content)) out.content = cleanContent(p.content as Json, label);
  return out;
}

export function cleanCatalog(input: Json, defaults: Defaults): Catalog {
  const { list: categories, slugs } = cleanCategories(input.categories);
  const rawProducts = isArr(input.products) ? items(input.products) : [];
  if (rawProducts.length > 3000) fail('عدد المنتجات أكبر من المسموح (3000).');
  const ids = new Set<string>();
  const productSlugs = new Set<string>();
  const products = rawProducts.map((p, i) => {
    if (!isArr(p)) fail('بيانات منتج غير صالحة.');
    return cleanProduct(p as Json, i, slugs, ids, productSlugs);
  });
  return { categories, products, settings: cleanSettings(isArr(input.settings) ? (input.settings as Json) : {}, defaults) };
}

/**
 * Staff send the whole catalog, but sections they may not edit are taken from the stored copy *before* validation,
 * so they cannot change them even by sending them. Without products:edit the save must not orphan products.
 */
export function mergeForPermissions(incoming: Json, stored: Catalog | null, perms: Permissions): Json {
  const base: Json = stored ?? { categories: [], products: [], settings: {} };
  const pick = (section: 'categories' | 'products' | 'settings') => {
    const src = allows(perms, section, 'edit') ? incoming : base;
    return src[section] !== undefined && src[section] !== null ? src[section] : [];
  };
  const merged: Json = { categories: pick('categories'), products: pick('products'), settings: pick('settings') };
  if (!allows(perms, 'products', 'edit')) {
    const slugs = new Set<string>();
    for (const c of items(merged.categories)) if (isArr(c) && 'slug' in (c as Json)) slugs.add(String((c as Json).slug));
    for (const p of items(merged.products)) {
      if (isArr(p) && 'category' in (p as Json) && !slugs.has(String((p as Json).category))) {
        fail('لا يمكن حذف قسم فيه منتجات دون صلاحية تعديل المنتجات. انقل منتجاته أولاً أو اطلب ذلك من المالك.', 403);
      }
    }
  }
  return merged;
}

/** Empty store used by reset mode "empty" (PHP `iris_blank_catalog`). */
export function blankCatalog(defaults: Defaults): Catalog {
  return {
    categories: [],
    products: [],
    settings: { shippingFee: defaults.shippingFee, freeShippingThreshold: defaults.freeShippingThreshold, coupons: {}, whatsapp: '', instagram: '', heroImage: '' },
    updatedAt: new Date().toISOString(),
  };
}
