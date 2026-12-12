'use client';

import { buildCatalog, type CatalogData } from '@iris/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, type ReactNode } from 'react';
import { PageLoader } from '@/components/common/PageLoader';
import { CatalogContext } from '@/data/catalog';
import { catalogApi } from '@/lib/adminApi';
import { ADMIN_KEYS } from './adminKeys';
import { CATALOG_KEY } from './catalog';

/**
 * داخل اللوحة يقرأ useCatalog() الكتالوج الكامل (المنتجات المخفية والقسائم) لا نسخة الزوار.
 */
export function AdminCatalogProvider({ children }: { children: ReactNode }) {
  const query = useQuery({ queryKey: ADMIN_KEYS.catalog, queryFn: async () => (await catalogApi.get()).catalog });
  const snapshot = useMemo(() => (query.data ? buildCatalog(query.data) : null), [query.data]);

  if (snapshot) return <CatalogContext.Provider value={snapshot}>{children}</CatalogContext.Provider>;
  if (query.isError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center" role="alert">
        <p className="font-body-md text-body-md text-deep-oxblood">{query.error.message}</p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="font-label-lg text-label-lg text-imperial-burgundy underline underline-offset-4"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }
  return <PageLoader />;
}

/** يطبّق نسخة الكتالوج التي أعادها الخادم بعد التعديل، ويُحدّث نسخة الزوار. */
export function useApplyCatalog(): (catalog: CatalogData) => void {
  const queryClient = useQueryClient();
  return useCallback(
    (catalog: CatalogData) => {
      queryClient.setQueryData(ADMIN_KEYS.catalog, catalog);
      void queryClient.invalidateQueries({ queryKey: CATALOG_KEY });
      void queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.overview });
      void queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.inventory });
    },
    [queryClient],
  );
}
