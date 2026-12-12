/** المحتوى الافتتاحي للمتجر (منتجات إنستغرام الأولى) — يُكتب في قاعدة بيانات فارغة. */
import { cleanCategory, cleanProduct, cleanSettings, type CatalogData } from '@iris/shared';
import raw from './starter-catalog.json' with { type: 'json' };

export function starterCatalog(): CatalogData {
  return {
    categories: raw.categories.map((c, i) => cleanCategory(c, `القسم رقم ${i + 1}`)),
    products: raw.products.map((p, i) => cleanProduct(p, i + 1)),
    settings: cleanSettings(raw.settings),
  };
}
