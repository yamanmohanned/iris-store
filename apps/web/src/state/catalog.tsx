'use client';

import { buildCatalog, type CatalogData } from '@iris/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { CatalogContext } from '@/data/catalog';
import { api } from '@/lib/api';

export const CATALOG_KEY = ['catalog'] as const;

/** كتالوج المتجر العام: النسخة التي رسمها الخادم أولاً، ثم تحديث صامت (عند العودة للصفحة وبعد 30 ثانية). */
export function CatalogProvider({ initial, children }: { initial: CatalogData; children: ReactNode }) {
  const [loadedAt] = useState(() => Date.now());
  const { data } = useQuery({
    queryKey: CATALOG_KEY,
    queryFn: async () => (await api<{ catalog: CatalogData }>('catalog')).catalog,
    initialData: initial,
    initialDataUpdatedAt: loadedAt,
    staleTime: 30_000,
  });
  const snapshot = useMemo(() => buildCatalog(data), [data]);
  return <CatalogContext.Provider value={snapshot}>{children}</CatalogContext.Provider>;
}
