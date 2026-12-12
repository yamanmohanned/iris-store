'use client';

import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useStoredState } from './storage';

interface WishlistContextValue {
  ids: string[];
  /** true بعد قراءة المفضلة المحفوظة في المتصفح */
  ready: boolean;
  has: (id: string) => boolean;
  toggle: (id: string) => boolean;
  remove: (id: string) => void;
}

const WishlistContext = createContext<WishlistContextValue | null>(null);

export function WishlistProvider({ children }: { children: ReactNode }) {
  const [ids, setIds, ready] = useStoredState<string[]>('iris.wishlist.v1', []);

  const has = useCallback((id: string) => ids.includes(id), [ids]);
  const toggle = useCallback(
    (id: string) => {
      const next = !ids.includes(id);
      setIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
      return next;
    },
    [ids, setIds],
  );
  const remove = useCallback((id: string) => setIds((prev) => prev.filter((x) => x !== id)), [setIds]);

  const value = useMemo(() => ({ ids, ready, has, toggle, remove }), [ids, ready, has, toggle, remove]);
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist(): WishlistContextValue {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used inside <WishlistProvider>');
  return ctx;
}
