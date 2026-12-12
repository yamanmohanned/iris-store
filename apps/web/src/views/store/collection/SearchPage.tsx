'use client';

import { useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { searchProducts, useCatalog } from '@/data/catalog';
import { CollectionView } from './CollectionView';

/** نتائج البحث للديسكتوب: `/search?q=…` (نفس واجهة القسم). */
export default function SearchPage() {
  const params = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const catalog = useCatalog();
  const items = useMemo(() => searchProducts(catalog, q), [catalog, q]);

  return (
    <CollectionView
      key={q}
      title={q ? `نتائج البحث عن «${q}»` : 'البحث'}
      breadcrumb="نتائج البحث"
      description={q ? `قطع تطابق «${q}» في الاسم أو رقم القطعة أو الوصف.` : 'اكتبي اسم القطعة أو رقمها في مربع البحث للوصول إليها مباشرة.'}
      items={items}
      promo={false}
      emptyHint={q ? 'لا توجد قطع مطابقة، جرّبي رقم القطعة أو اسماً أقصر.' : 'اكتبي اسم القطعة أو رقمها للبحث.'}
    />
  );
}
