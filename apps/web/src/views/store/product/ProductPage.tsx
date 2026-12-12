'use client';

import { useRouteParam } from '@/hooks/useRouteParam';
import { getProduct, isProductVisible, useCatalog } from '@/data/catalog';
import NotFoundPage from '@/views/store/system/NotFoundPage';
import { ProductView } from './ProductView';

/** `/products/:slug` — تفاصيل المنتج للديسكتوب. */
export default function ProductPage() {
  const slug = useRouteParam('slug');
  const catalog = useCatalog();
  const product = getProduct(catalog, slug);
  if (!product || !isProductVisible(catalog, product)) return <NotFoundPage />;
  return <ProductView key={product.id} product={product} />;
}
