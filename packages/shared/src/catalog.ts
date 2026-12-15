import { normalizeArabic, stripMarks } from './text.js';
import type { CatalogData, Category, CategorySlug, Product, StoreSettings } from './types.js';

/** قيم متجر جديد (أو بعد إعادة الضبط «متجر فارغ») — نفس القيم الافتراضية للإعدادات. */
export const DEFAULT_SETTINGS: StoreSettings = {
  shippingFee: 5000,
  freeShippingThreshold: 50000,
  coupons: {},
  whatsapp: '',
  instagram: '',
  phone: '',
  email: '',
  address: '',
  heroImage: '',
};

export interface CatalogSnapshot extends CatalogData {
  /** الأقسام الظاهرة للزوار بترتيب المالك */
  visibleCategories: Category[];
  /** المنتجات الظاهرة للزوار (غير مخفية وقسمها ظاهر) بترتيب المالك */
  visibleProducts: Product[];
  byId: Map<string, Product>;
  bySlug: Map<string, Product>;
}

export function buildCatalog(data: CatalogData): CatalogSnapshot {
  const settings = { ...DEFAULT_SETTINGS, ...data.settings, coupons: data.settings?.coupons ?? {} };
  const visibleCategories = data.categories.filter((c) => !c.hidden);
  const shown = new Set(visibleCategories.map((c) => c.slug));
  return {
    ...data,
    settings,
    visibleCategories,
    visibleProducts: data.products.filter((p) => !p.hidden && shown.has(p.category)),
    byId: new Map(data.products.map((p) => [p.id, p])),
    bySlug: new Map(data.products.map((p) => [p.slug, p])),
  };
}

/** منتج بالمعرّف أو الرابط (يشمل المخفي — الصفحات تقرر عرضه). */
export function getProduct(catalog: CatalogSnapshot, idOrSlug: string | undefined): Product | undefined {
  if (!idOrSlug) return undefined;
  return catalog.byId.get(idOrSlug) ?? catalog.bySlug.get(idOrSlug);
}

/** هل يظهر المنتج للزوار؟ */
export function isProductVisible(catalog: CatalogSnapshot, p: Product): boolean {
  return !p.hidden && catalog.visibleCategories.some((c) => c.slug === p.category);
}

export function getCategory(catalog: CatalogSnapshot, slug: string | undefined): Category | undefined {
  return catalog.categories.find((c) => c.slug === slug);
}

/** منتجات القسم الظاهرة للزوار بترتيب المالك. */
export function productsByCategory(catalog: CatalogSnapshot, slug: CategorySlug): Product[] {
  return catalog.visibleProducts.filter((p) => p.category === slug);
}

export type Family = 'couple' | 'gift' | 'steel' | 'other';

export const familyLabels: Record<Family, string> = {
  couple: 'لشخصين (كبلز)',
  gift: 'هدايا تحمل رسالة',
  steel: 'ستانلس ستيل',
  other: 'قطع أخرى',
};

/** تصنيف فرعي مشتق من الاسم/الوصف/المعدن. */
export function familyOf(p: Product): Family {
  const t = `${p.name} ${p.summary} ${p.metal}`;
  if (/كبلز|ثنائي|لشخصين/.test(t)) return 'couple';
  if (/أحبك|رسالة|صورة|أمني/.test(t)) return 'gift';
  if (/ستانلس|ستيل/.test(t)) return 'steel';
  return 'other';
}

/** يطابق اسماً ظاهراً في التصميم (مثل «قلادة ذهبية رقم 102») مع منتج الكتالوج. */
export function findProductByName(catalog: CatalogSnapshot, name: string | null | undefined): Product | undefined {
  if (!name) return undefined;
  const n = stripMarks(name);
  const products = catalog.visibleProducts;
  return (
    products.find((p) => stripMarks(p.shortName) === n || stripMarks(p.name) === n) ??
    products.find((p) => n.includes(stripMarks(p.shortName)) || stripMarks(p.name).includes(n))
  );
}

/** بحث نصي بسيط على الاسم/الرمز/الوصف. */
export function searchProducts(catalog: CatalogSnapshot, query: string): Product[] {
  const q = normalizeArabic(query);
  if (!q) return [];
  return catalog.visibleProducts.filter((p) =>
    [p.name, p.shortName, p.sku, p.summary, p.metal, ...(p.tags ?? [])].some((s) => normalizeArabic(s).includes(q)),
  );
}

/** قطع مقترحة لشرائط «مختارات آيريس»: المتوفرة فقط، وتتقدّمها الأكثر طلباً والجديدة. */
export function featuredPicks(products: Product[], limit = 8): Product[] {
  const inStock = products.filter((p) => p.stock > 0);
  const featured = inStock.filter((p) => p.badge === 'bestseller' || p.badge === 'new');
  return (featured.length >= 4 ? featured : inStock).slice(0, limit);
}

export const badgeLabels: Record<NonNullable<Product['badge']>, string> = {
  new: 'جديد',
  sale: 'تخفيض',
  exclusive: 'إصدار خاص',
  bestseller: 'الأكثر طلباً',
  limited: 'إصدار حصري',
  soldout: 'نفد مؤقتاً',
};
