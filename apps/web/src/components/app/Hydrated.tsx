'use client';

import type { ReactNode } from 'react';
import { PageLoader } from '@/components/common/PageLoader';
import { useCart } from '@/state/cart';
import { useOrders } from '@/state/orders';
import { useWishlist } from '@/state/wishlist';

/**
 * صفحات محتواها كله من المتصفح (السلة، طلباتي، المفضلة): تنتظر قراءة المحفوظ
 * حتى لا تظهر «فارغة» لحظة ثم تمتلئ.
 */
export function Hydrated({ need, children }: { need: Array<'cart' | 'orders' | 'wishlist'>; children: ReactNode }) {
  const ready = { cart: useCart().ready, orders: useOrders().ready, wishlist: useWishlist().ready };
  return need.every((n) => ready[n]) ? <>{children}</> : <PageLoader />;
}
