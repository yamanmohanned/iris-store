import seoPages from '@/data/seoPages.json';
import type { Product } from '@/data/types';

/**
 * أقسام لا يحفظها المالك: «كل المنتجات» (/collections/all) و«العروض» (/collections/offers).
 * العناوين والأوصاف في src/data/seoPages.json حتى يقرأها الخادم أيضاً (server/api/inc/seo.php).
 * قسم حقيقي بالمعرّف نفسه يتقدم عليها دائماً.
 */
export const VIRTUAL_COLLECTIONS = seoPages.collections as Record<string, { title: string; description: string }>;

export const onSale = (p: Product) => !!p.oldPrice && p.oldPrice > p.price;

/** منتجات قسم افتراضي من المنتجات الظاهرة. */
export function virtualCollectionItems(slug: string, visibleProducts: Product[]): Product[] {
  return slug === 'offers' ? visibleProducts.filter(onSale) : visibleProducts;
}
