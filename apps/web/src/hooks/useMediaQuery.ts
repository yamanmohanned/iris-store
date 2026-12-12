'use client';

import { createContext, useContext, useSyncExternalStore } from 'react';

/** تخمين الخادم من ترويسات الجهاز (انظر server/device.ts): يطابق أول رسم، ثم يحسم المتصفح. */
export const ServerMobileContext = createContext(false);

/** يتتبّع media query ويعيد التصيير عند تغيّره. */
export function useMediaQuery(query: string, serverValue = false): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', notify);
      return () => mql.removeEventListener('change', notify);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

/** الموبايل = أقل من 768px (نقطة md في Tailwind). */
export function useIsMobile(): boolean {
  return useMediaQuery('(max-width: 767px)', useContext(ServerMobileContext));
}
