import { cleanCategory, cleanProduct, cleanSettings, type CatalogData } from '@iris/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { CatalogProvider } from '@/state/catalog';

const category = cleanCategory(
  { slug: 'rings', name: 'خواتم', title: 'خواتم', description: 'خواتم أنيقة', image: '/images/ring.jpg' },
  'rings',
);
const product = (id: string, price: number, stock: number, extra: Record<string, unknown> = {}) =>
  cleanProduct(
    {
      id,
      slug: id,
      sku: id.toUpperCase(),
      name: `منتج ${id}`,
      shortName: id,
      category: 'rings',
      summary: 'وصف',
      metal: 'فضة',
      price,
      stock,
      image: '/images/x.jpg',
      ...extra,
    },
    1,
  );

export const catalogData = (overrides: Partial<CatalogData['settings']> = {}): CatalogData => ({
  categories: [category],
  products: [
    product('p1', 10_000, 5, { oldPrice: 12_000 }),
    product('p2', 25_000, 1),
    product('gone', 9_000, 0, { badge: 'soldout' }),
    product('secret', 5_000, 9, { hidden: true }),
  ],
  settings: cleanSettings({ shippingFee: 5000, freeShippingThreshold: 50_000, ...overrides }),
});

export function wrapper(data: CatalogData = catalogData()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <CatalogProvider initial={data}>{children}</CatalogProvider>
      </QueryClientProvider>
    );
  };
}
