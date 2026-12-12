'use client';

/**
 * الكتالوج الحي في المتصفح: يأتي من الخادم مع أول رسم للصفحة (state/catalog.tsx) ويُقرأ من السياق.
 * الدوال المساعدة (getProduct، searchProducts…) خالصة في @iris/shared وتأخذ الكتالوج كمعامل.
 */
import type { CatalogSnapshot } from '@iris/shared';
import { createContext, useContext } from 'react';

export const CatalogContext = createContext<CatalogSnapshot | null>(null);

export function useCatalog(): CatalogSnapshot {
  const catalog = useContext(CatalogContext);
  if (!catalog) throw new Error('useCatalog must be used inside a catalog provider');
  return catalog;
}

export {
  badgeLabels,
  familyLabels,
  familyOf,
  featuredPicks,
  findProductByName,
  getCategory,
  getProduct,
  isProductVisible,
  productsByCategory,
  searchProducts,
  type CatalogSnapshot,
  type Family,
} from '@iris/shared';
