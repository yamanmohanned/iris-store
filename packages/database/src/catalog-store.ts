/**
 * قراءة الكتالوج من قاعدة البيانات وكتابته بشكله المشترك (CatalogData).
 * يستخدمه الخادم، والبذر الأولي، وإعادة الضبط، واستيراد البيانات القديمة.
 */
import type { CatalogData, Category, Product, ProductContent, StoreSettings } from '@iris/shared';
import { DEFAULT_SETTINGS } from '@iris/shared';
import type { Tx, Db } from './client.js';
import { Prisma } from './generated/prisma/client.js';
import { starterCatalog } from './starter.js';

type Reader = Db | Tx;

const productInclude = {
  category: { select: { slug: true } },
  media: { orderBy: [{ kind: 'asc' }, { position: 'asc' }] },
} satisfies Prisma.ProductInclude;

export type ProductRow = Prisma.ProductGetPayload<{ include: typeof productInclude }>;
type CategoryRow = Prisma.CategoryGetPayload<object>;

export function toCategory(row: CategoryRow): Category {
  return {
    slug: row.slug,
    name: row.name,
    title: row.title,
    description: row.description,
    image: row.image,
    ...(row.unit ? { unit: row.unit } : {}),
    ...(row.hidden ? { hidden: true } : {}),
  };
}

export function toProduct(row: ProductRow): Product {
  const gallery = row.media.filter((m) => m.kind === 'image').map((m) => m.url);
  const videos = row.media.filter((m) => m.kind === 'video').map((m) => m.url);
  const customColors = row.customColors as unknown as NonNullable<Product['customColors']>;
  const sizes = row.sizes as unknown as NonNullable<Product['sizes']>;
  return {
    id: row.id,
    slug: row.slug,
    sku: row.sku,
    name: row.name,
    shortName: row.shortName,
    category: row.category.slug,
    summary: row.summary,
    metal: row.metal,
    price: row.price,
    stock: row.stock,
    image: row.image,
    gallery,
    ...(row.oldPrice ? { oldPrice: row.oldPrice } : {}),
    ...(row.badge ? { badge: row.badge } : {}),
    ...(row.swatches.length ? { swatches: row.swatches as NonNullable<Product['swatches']> } : {}),
    ...(customColors.length ? { customColors } : {}),
    ...(sizes.length ? { sizes } : {}),
    ...(row.tags.length ? { tags: row.tags } : {}),
    ...(videos.length ? { videos } : {}),
    ...(row.source ? { source: row.source } : {}),
    ...(row.sourceUrl ? { sourceUrl: row.sourceUrl } : {}),
    ...(row.hidden ? { hidden: true } : {}),
    ...(row.content ? { content: row.content as unknown as ProductContent } : {}),
  };
}

export async function readCategories(db: Reader): Promise<Category[]> {
  return (await db.category.findMany({ orderBy: [{ position: 'asc' }, { id: 'asc' }] })).map(toCategory);
}

export async function readProducts(db: Reader): Promise<Product[]> {
  const rows = await db.product.findMany({ include: productInclude, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] });
  return rows.map(toProduct);
}

export async function readProduct(db: Reader, id: string): Promise<Product | null> {
  const row = await db.product.findUnique({ where: { id }, include: productInclude });
  return row ? toProduct(row) : null;
}

const fees = (v: unknown): Record<string, number> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => Number.isInteger(e[1])))
    : {};

export async function readSettings(db: Reader): Promise<StoreSettings> {
  const [row, coupons] = await Promise.all([
    db.storeSettings.findUnique({ where: { id: 1 } }),
    db.coupon.findMany({ orderBy: { position: 'asc' } }),
  ]);
  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    shippingFee: row.shippingFee,
    freeShippingThreshold: row.freeShippingThreshold,
    coupons: Object.fromEntries(coupons.map((c) => [c.code, { percent: c.percent, label: c.label }])),
    whatsapp: row.whatsapp,
    instagram: row.instagram,
    phone: row.phone,
    email: row.email,
    address: row.address,
    governorateFees: fees(row.governorateFees),
    heroImage: row.heroImage,
    ...(row.branding ? { branding: row.branding as unknown as StoreSettings['branding'] } : {}),
  };
}

export async function readCatalog(db: Reader): Promise<CatalogData> {
  const [categories, products, settings] = await Promise.all([readCategories(db), readProducts(db), readSettings(db)]);
  return { categories, products, settings };
}

/** أعمدة المنتج (بلا الوسائط والقسم). */
export function productColumns(p: Product) {
  return {
    slug: p.slug,
    sku: p.sku,
    name: p.name,
    shortName: p.shortName,
    summary: p.summary,
    metal: p.metal,
    price: p.price,
    oldPrice: p.oldPrice ?? null,
    badge: p.badge ?? null,
    stock: p.stock,
    image: p.image,
    swatches: p.swatches ?? [],
    tags: p.tags ?? [],
    customColors: (p.customColors ?? []) as unknown as Prisma.InputJsonValue,
    sizes: (p.sizes ?? []) as unknown as Prisma.InputJsonValue,
    content: p.content ? (p.content as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
    source: p.source ?? null,
    sourceUrl: p.sourceUrl ?? null,
    hidden: !!p.hidden,
  };
}

export function productMediaRows(p: Product) {
  return [
    ...p.gallery.map((url, position) => ({ kind: 'image' as const, url, position })),
    ...(p.videos ?? []).map((url, position) => ({ kind: 'video' as const, url, position })),
  ];
}

export function categoryColumns(c: Category) {
  return {
    name: c.name,
    title: c.title,
    description: c.description,
    image: c.image,
    unit: c.unit ?? '',
    hidden: !!c.hidden,
  };
}

export async function writeSettings(tx: Tx, settings: StoreSettings): Promise<void> {
  const data = {
    shippingFee: settings.shippingFee,
    freeShippingThreshold: settings.freeShippingThreshold,
    whatsapp: settings.whatsapp ?? '',
    instagram: settings.instagram ?? '',
    phone: settings.phone ?? '',
    email: settings.email ?? '',
    address: settings.address ?? '',
    governorateFees: (settings.governorateFees ?? {}) as Prisma.InputJsonValue,
    heroImage: settings.heroImage ?? '',
    branding: settings.branding ? (settings.branding as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
  };
  await tx.storeSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  await tx.coupon.deleteMany({});
  const coupons = Object.entries(settings.coupons).map(([code, c], position) => ({ code, percent: c.percent, label: c.label, position }));
  if (coupons.length) await tx.coupon.createMany({ data: coupons });
}

/** يستبدل الأقسام والمنتجات والإعدادات كلها (البذر وإعادة الضبط). الطلبات لا تُمس: تحتفظ بنسخة القطع. */
export async function replaceCatalog(tx: Tx, catalog: CatalogData): Promise<void> {
  await tx.product.deleteMany({});
  await tx.category.deleteMany({});
  const ids = new Map<string, number>();
  for (const [position, c] of catalog.categories.entries()) {
    const row = await tx.category.create({ data: { slug: c.slug, ...categoryColumns(c), position } });
    ids.set(c.slug, row.id);
  }
  for (const [position, p] of catalog.products.entries()) {
    const categoryId = ids.get(p.category);
    if (categoryId === undefined) throw new Error(`product ${p.id}: unknown category ${p.category}`);
    await tx.product.create({
      data: { id: p.id, categoryId, position, ...productColumns(p), media: { create: productMediaRows(p) } },
    });
  }
  await writeSettings(tx, catalog.settings);
}

/**
 * يملأ قاعدة بيانات جديدة بالمحتوى الافتتاحي. آمن للتكرار: لا يكتب شيئاً إن وُجدت إعدادات أو أقسام
 * (متجر مضبوط، أو بيانات مستوردة، أو «متجر فارغ» بعد إعادة الضبط). يعيد true إن بذر.
 */
export async function seedStarterCatalog(db: Db): Promise<boolean> {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('catalog', 0))`;
      const [settings, categories] = await Promise.all([tx.storeSettings.count(), tx.category.count()]);
      if (settings || categories) return false;
      await replaceCatalog(tx, starterCatalog());
      return true;
    },
    { timeout: 60_000 },
  );
}
