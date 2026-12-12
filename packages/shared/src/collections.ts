import seoPages from './seo-pages.json' with { type: 'json' };
import type { Product } from './types.js';

/**
 * أقسام لا يحفظها المالك: «كل المنتجات» (/collections/all) و«العروض» (/collections/offers).
 * قسم حقيقي بالمعرّف نفسه يتقدم عليها دائماً.
 */
export const VIRTUAL_COLLECTIONS = seoPages.collections as Record<string, { title: string; description: string }>;

export const onSale = (p: Product) => !!p.oldPrice && p.oldPrice > p.price;

/** منتجات قسم افتراضي من المنتجات الظاهرة. */
export function virtualCollectionItems(slug: string, visibleProducts: Product[]): Product[] {
  return slug === 'offers' ? visibleProducts.filter(onSale) : visibleProducts;
}
