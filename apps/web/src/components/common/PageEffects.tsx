'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { recordPath } from '@/lib/navigation';

/** يسجّل مسار التنقل، ويعيد تمرير إطار الموبايل الداخلي للأعلى (النافذة يتولاها Next). */
export function NavigationTracker() {
  const pathname = usePathname();
  useEffect(() => {
    recordPath(pathname);
    document.querySelectorAll<HTMLElement>('[data-scroll-root]').forEach((el) => el.scrollTo(0, 0));
  }, [pathname]);
  return null;
}

/** أيقونات Material Symbols مخفية حتى يجهز خطها، فلا تظهر أسماؤها (shopping_bag، search…) كنص أثناء التحميل. */
export function IconFontGate() {
  useEffect(() => {
    const root = document.documentElement;
    if (!document.fonts?.load) {
      root.classList.add('icons-ready');
      return;
    }
    document.fonts
      .load('24px "Material Symbols Outlined"', 'home')
      .then((faces) => faces.length > 0 && root.classList.add('icons-ready'))
      .catch(() => undefined);
  }, []);
  return null;
}
