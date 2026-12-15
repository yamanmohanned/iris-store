import { FONT_FILE_PATTERN, FONT_PRESETS, type Branding, type FontRef } from '../branding.js';
import { DEFAULT_SETTINGS } from '../catalog.js';
import { GOVERNORATES, type DeliveryZone } from '../checkout.js';
import { fail } from '../errors.js';
import type { Category, Product, ProductContent, StoreSettings } from '../types.js';
import { arrayDoc, asRecord, boolDoc, cleaned, doc, int, intDoc, isRecord, mediaUrl, objectDoc, slug, str, textDoc } from './fields.js';

export const BADGES = ['new', 'sale', 'exclusive', 'bestseller', 'limited', 'soldout'] as const;
export const SWATCHES = ['gold', 'white', 'rose', 'silver', 'black'] as const;
export const MAX_CATEGORIES = 200;
export const MAX_PRODUCTS = 3000;
export const MAX_GALLERY = 12;
export const MAX_VIDEOS = 3;
export const MAX_COUPONS = 100;

export function cleanCategory(input: unknown, label = 'القسم'): Category {
  if (!isRecord(input)) fail('بيانات قسم غير صالحة.');
  const c = input;
  const s = slug(c.slug, `معرّف ${label}`);
  const name = str(c.name, 80, true, `اسم ${label}`);
  const category: Category = {
    slug: s,
    name,
    title: str(c.title !== '' && c.title != null ? c.title : name, 120, true, `عنوان ${label}`),
    description: str(c.description, 1500, false, `وصف ${label}`),
    image: mediaUrl(c.image, `صورة ${label}`),
  };
  const unit = str(c.unit, 40);
  if (unit) category.unit = unit;
  if (c.hidden) category.hidden = true;
  return category;
}

function cleanContent(c: Record<string, unknown>, label: string): ProductContent {
  const out: ProductContent = { description: [], specs: [] };
  if (Array.isArray(c.description)) {
    for (const para of c.description.slice(0, 10)) {
      const p = str(para, 3000, false, `وصف ${label}`);
      if (p) out.description.push(p);
    }
  }
  if (Array.isArray(c.specs)) {
    for (const spec of c.specs.slice(0, 40)) {
      if (!isRecord(spec)) continue;
      const l = str(spec.label, 120);
      const v = str(spec.value, 300);
      if (l && v) out.specs.push({ label: l, value: v });
    }
  }
  if (isRecord(c.story)) {
    const s = c.story;
    out.story = {
      eyebrow: str(s.eyebrow, 120),
      title: str(s.title, 200),
      body: str(s.body, 3000),
      hallmarkTitle: str(s.hallmarkTitle, 120),
      hallmarkNumber: str(s.hallmarkNumber, 60),
    };
  }
  if (isRecord(c.certificate)) {
    const s = c.certificate;
    out.certificate = { title: str(s.title, 120), note: str(s.note, 300), badge: str(s.badge, 60) };
  }
  return out;
}

/** ينظّف منتجاً واحداً. وجود القسم وتفرّد المعرّف والرابط يتحقق منهما الخادم على قاعدة البيانات. */
export function cleanProduct(input: unknown, position = 0): Product {
  if (!isRecord(input)) fail('بيانات منتج غير صالحة.');
  const p = input;
  const name = str(p.name, 200, true, position ? `اسم المنتج رقم ${position}` : 'اسم المنتج');
  const label = `المنتج «${name}»`;
  const id = str(p.id, 64, true, `معرّف ${label}`);
  if (!/^[A-Za-z0-9_-]+$/.test(id)) fail(`معرّف ${label} غير صالح أو مكرر.`);
  const category = str(p.category, 120, true, `قسم ${label}`);
  const image = mediaUrl(p.image, `صورة ${label}`);
  const gallery = (Array.isArray(p.gallery) ? p.gallery.slice(0, MAX_GALLERY) : [])
    .map((g) => mediaUrl(g, `صورة ${label}`))
    .filter(Boolean);
  if (!gallery.length && image) gallery.push(image);

  const out: Product = {
    id,
    slug: slug(p.slug, `رابط ${label}`),
    sku: str(p.sku, 40, false, `رمز ${label}`),
    name,
    shortName: str(p.shortName !== '' && p.shortName != null ? p.shortName : name, 120, true, `الاسم المختصر لـ${label}`),
    category,
    summary: str(p.summary, 500, false, `وصف ${label}`),
    metal: str(p.metal, 120, false, `خامة ${label}`),
    price: int(p.price ?? 0, 0, 1_000_000_000, `سعر ${label}`),
    stock: int(p.stock ?? 0, 0, 1_000_000, `كمية ${label}`),
    image,
    gallery,
  };
  if (p.oldPrice != null && p.oldPrice !== '' && Number(p.oldPrice) > 0)
    out.oldPrice = int(p.oldPrice, 0, 1_000_000_000, `السعر القديم لـ${label}`);
  if ((BADGES as readonly unknown[]).includes(p.badge)) out.badge = p.badge as Product['badge'];
  if (Array.isArray(p.swatches)) {
    const sw = [...new Set(p.swatches.filter((x): x is (typeof SWATCHES)[number] => (SWATCHES as readonly unknown[]).includes(x)))];
    if (sw.length) out.swatches = sw;
  }
  if (Array.isArray(p.customColors)) {
    const colors = new Map<string, string>();
    for (const c of p.customColors.slice(0, 12)) {
      if (!isRecord(c)) continue;
      const colorName = str(c.name, 30, true, `اسم لون ${label}`);
      const hex = typeof c.hex === 'string' ? c.hex.toLowerCase() : '';
      if (!/^#[0-9a-f]{6}$/.test(hex)) fail(`درجة اللون «${colorName}» في ${label} غير صالحة.`);
      colors.set(colorName, hex);
    }
    if (colors.size) out.customColors = [...colors].map(([n, hex]) => ({ name: n, hex }));
  }
  if (Array.isArray(p.sizes)) {
    const sizes = p.sizes
      .slice(0, 30)
      .filter(isRecord)
      .map((x) => {
        const size: NonNullable<Product['sizes']>[number] = { label: str(x.label, 40, true, `مقاس ${label}`) };
        const note = str(x.note, 80);
        if (note) size.note = note;
        if (x.soldOut) size.soldOut = true;
        return size;
      });
    if (sizes.length) out.sizes = sizes;
  }
  if (Array.isArray(p.tags)) {
    const tags = p.tags
      .slice(0, 20)
      .map((t) => str(t, 40))
      .filter(Boolean);
    if (tags.length) out.tags = tags;
  }
  if (Array.isArray(p.videos)) {
    const videos = p.videos
      .slice(0, MAX_VIDEOS)
      .map((v) => mediaUrl(v, `فيديو ${label}`))
      .filter(Boolean);
    if (videos.length) out.videos = videos;
  }
  const source = str(p.source, 80);
  if (source) {
    if (!/^ig:[A-Za-z0-9_]+$/.test(source)) fail(`مصدر ${label} غير صالح.`);
    out.source = source;
    const sourceUrl = mediaUrl(p.sourceUrl, `رابط مصدر ${label}`);
    if (sourceUrl) out.sourceUrl = sourceUrl;
  }
  if (p.hidden) out.hidden = true;
  if (isRecord(p.content)) out.content = cleanContent(p.content, label);
  return out;
}

function cleanFont(f: unknown, label: string): FontRef | undefined {
  if (!isRecord(f)) return undefined;
  if ('preset' in f) {
    const preset = FONT_PRESETS.find((p) => p.id === f.preset);
    if (!preset) fail(`${label}: الخط غير معروف.`);
    return { preset: preset.id };
  }
  const name = str(f.name, 60, true, `اسم ${label}`);
  const regular = str(f.regular, 200, true, `ملف ${label}`);
  if (!FONT_FILE_PATTERN.test(regular)) fail(`${label}: ملف الخط غير صالح. ارفعه من صفحة الهوية.`);
  const bold = str(f.bold, 200);
  if (bold && !FONT_FILE_PATTERN.test(bold)) fail(`${label}: ملف الخط العريض غير صالح.`);
  return bold ? { name, regular, bold } : { name, regular };
}

export function cleanBranding(input: unknown): Branding | undefined {
  if (!isRecord(input)) return undefined;
  const out: Branding = {};
  const logo = mediaUrl(input.logo, 'الشعار');
  if (logo) out.logo = logo;
  const logoDark = mediaUrl(input.logoDark, 'شعار الخلفيات الداكنة');
  if (logoDark) out.logoDark = logoDark;
  if (input.logoTint) out.logoTint = true;
  if (input.showWordmark === false) out.showWordmark = false;
  const body = cleanFont(input.bodyFont, 'خط النصوص');
  if (body) out.bodyFont = body;
  const heading = cleanFont(input.headingFont, 'خط العناوين');
  if (heading) out.headingFont = heading;
  return Object.keys(out).length ? out : undefined;
}

export function cleanSettings(input: unknown): StoreSettings {
  const s = asRecord(input);
  const coupons: StoreSettings['coupons'] = {};
  if (isRecord(s.coupons)) {
    for (const [rawCode, c] of Object.entries(s.coupons).slice(0, MAX_COUPONS)) {
      const code = rawCode.trim().toUpperCase();
      if (!/^[A-Z0-9_-]{2,24}$/.test(code) || !isRecord(c)) fail(`رمز القسيمة «${code}» غير صالح (حروف إنجليزية وأرقام فقط).`);
      coupons[code] = { percent: int(c.percent ?? 0, 1, 90, `نسبة القسيمة ${code}`), label: str(c.label, 80, false, 'وصف القسيمة') };
    }
  }
  const whatsapp = String(s.whatsapp ?? '').replace(/\D+/g, '');
  if (whatsapp.length > 15) fail('رقم واتساب غير صالح.');
  const instagram = String(s.instagram ?? '')
    .trim()
    .replace(/^@+/, '');
  if (instagram && !/^[A-Za-z0-9._]{1,30}$/.test(instagram)) fail('اسم حساب إنستغرام غير صالح.');
  const phone = String(s.phone ?? '').replace(/\D+/g, '');
  if (phone.length > 15) fail('رقم هاتف المتجر غير صالح.');
  const email = String(s.email ?? '').trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('البريد الإلكتروني للمتجر غير صالح.');
  if (email.length > 120) fail('البريد الإلكتروني للمتجر طويل جداً.');
  const address = String(s.address ?? '').trim();
  if (address.length > 200) fail('عنوان المتجر أطول من 200 حرف.');
  const deliveryZones: Record<string, DeliveryZone> = {};
  if (isRecord(s.deliveryZones)) {
    for (const g of GOVERNORATES) {
      const z = s.deliveryZones[g.value];
      if (!isRecord(z)) continue;
      const zone: DeliveryZone = {};
      if (z.fee !== undefined && z.fee !== null && z.fee !== '') zone.fee = int(z.fee, 0, 10_000_000, `أجور التوصيل إلى ${g.value}`);
      if (z.disabled === true) zone.disabled = true;
      if (Object.keys(zone).length) deliveryZones[g.value] = zone;
    }
  }
  const out: StoreSettings = {
    shippingFee: int(s.shippingFee ?? DEFAULT_SETTINGS.shippingFee, 0, 10_000_000, 'أجور التوصيل'),
    freeShippingThreshold: int(s.freeShippingThreshold ?? DEFAULT_SETTINGS.freeShippingThreshold, 0, 1_000_000_000, 'حد التوصيل المجاني'),
    coupons,
    whatsapp,
    instagram,
    phone,
    email,
    address,
    heroImage: mediaUrl(s.heroImage, 'صورة الغلاف'),
  };
  if (Object.keys(deliveryZones).length) out.deliveryZones = deliveryZones;
  const branding = cleanBranding(s.branding);
  if (branding) out.branding = branding;
  return out;
}

const categoryShape = {
  slug: textDoc(120),
  name: textDoc(80),
  title: textDoc(120),
  description: textDoc(1500),
  image: textDoc(500),
  unit: textDoc(40),
  hidden: boolDoc(),
};

export const categorySchema = cleaned(categoryShape, (raw) => cleanCategory(raw));

const productShape = {
  id: textDoc(64),
  slug: textDoc(120),
  sku: textDoc(40),
  name: textDoc(200),
  shortName: textDoc(120),
  category: textDoc(120),
  summary: textDoc(500),
  metal: textDoc(120),
  price: intDoc(0, 1_000_000_000),
  oldPrice: intDoc(0, 1_000_000_000),
  stock: intDoc(0, 1_000_000),
  badge: doc({ type: 'string', enum: [...BADGES] }),
  image: textDoc(500),
  gallery: arrayDoc({ type: 'string' }, MAX_GALLERY),
  videos: arrayDoc({ type: 'string' }, MAX_VIDEOS),
  source: textDoc(80),
  sourceUrl: textDoc(500),
  swatches: arrayDoc({ type: 'string', enum: [...SWATCHES] }),
  customColors: arrayDoc({ type: 'object' }, 12),
  sizes: arrayDoc({ type: 'object' }, 30),
  tags: arrayDoc({ type: 'string' }, 20),
  hidden: boolDoc(),
  content: objectDoc(),
};

export const productSchema = cleaned(productShape, (raw) => cleanProduct(raw));

const brandingShape = {
  logo: textDoc(500),
  logoDark: textDoc(500),
  logoTint: boolDoc(),
  showWordmark: boolDoc(),
  bodyFont: objectDoc(),
  headingFont: objectDoc(),
};

/** إعدادات البيع والتواصل (صفحة «المتجر»): بلا الهوية. */
export const storeSettingsSchema = cleaned(
  {
    shippingFee: intDoc(0, 10_000_000),
    freeShippingThreshold: intDoc(0, 1_000_000_000),
    coupons: objectDoc(),
    whatsapp: textDoc(15),
    instagram: textDoc(30),
    heroImage: textDoc(500),
  },
  (raw) => {
    const { branding: _branding, ...settings } = cleanSettings({ ...raw, branding: undefined });
    return settings;
  },
);

export const brandingSchema = cleaned(brandingShape, (raw) => cleanBranding(raw) ?? {});

export const reorderSchema = cleaned({ ids: arrayDoc({ type: 'string' }, MAX_PRODUCTS) }, (raw) => {
  if (!Array.isArray(raw.ids) || raw.ids.length > MAX_PRODUCTS || raw.ids.some((x) => typeof x !== 'string' || x.length > 120)) {
    fail('ترتيب غير صالح.');
  }
  return { ids: raw.ids as string[] };
});
