'use client';

import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';

/** قراءة/كتابة آمنة لـ localStorage (قد يكون غير متاح في الوضع الخاص). */
export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJSON(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* التخزين غير متاح — نتجاهل */
  }
}

/**
 * حالة محفوظة في المتصفح. الخادم لا يعرف محتواها، فأول رسم بالقيمة الابتدائية (حتى يتطابق مع HTML الخادم)
 * ثم تُقرأ المحفوظة؛ `ready` تصير true بعدها (لا تُقرَّر تحويلات «السلة فارغة» قبلها).
 */
export function useStoredState<T>(key: string, initial: T, revive?: (stored: unknown) => T): [T, Dispatch<SetStateAction<T>>, boolean] {
  const [value, setValue] = useState<T>(initial);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const stored = readJSON<unknown>(key, null);
    if (stored !== null) setValue(revive ? revive(stored) : (stored as T));
    setReady(true);
    // المفتاح ثابت طوال عمر المكوّن
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (ready) writeJSON(key, value);
  }, [ready, key, value]);

  return [value, setValue, ready];
}
