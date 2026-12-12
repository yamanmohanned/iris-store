'use client';

import type { CatalogData } from '@iris/shared';
import { useCallback, useState } from 'react';
import { useApplyCatalog } from '@/state/adminCatalog';
import { useToast } from '@/state/toast';

export { newId, slugify, uniqueSlug } from '@iris/shared';

/**
 * تنفيذ تعديل على الكتالوج (إنشاء/تعديل/حذف/ترتيب) على الخادم واعتماد النسخة التي يعيدها.
 * يعيد false ويعرض رسالة الخادم عند الرفض.
 */
export function useCatalogEditor() {
  const apply = useApplyCatalog();
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const commit = useCallback(
    async (operation: () => Promise<{ catalog: CatalogData }>, success?: string): Promise<boolean> => {
      setSaving(true);
      try {
        apply((await operation()).catalog);
        if (success) toast.show(success, 'check_circle');
        return true;
      } catch (e) {
        toast.show(e instanceof Error ? e.message : 'تعذر الحفظ', 'error');
        return false;
      } finally {
        setSaving(false);
      }
    },
    [apply, toast],
  );

  return { commit, saving };
}
