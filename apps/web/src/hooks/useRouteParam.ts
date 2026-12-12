'use client';

import { useParams } from 'next/navigation';

/** جزء من مسار الصفحة (/products/:slug) بعد فك ترميزه (المعرّفات قد تكون عربية). */
export function useRouteParam(name: string): string | undefined {
  const value = (useParams() as Record<string, string | string[] | undefined>)[name];
  if (typeof value !== 'string') return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
