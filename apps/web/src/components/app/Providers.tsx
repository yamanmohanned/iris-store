'use client';

import type { CatalogData } from '@iris/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { BrandingRuntime } from '@/components/common/BrandingRuntime';
import { IconFontGate, NavigationTracker } from '@/components/common/PageEffects';
import { AmbientBackdrop } from '@/components/store/AmbientBackdrop';
import { ServerMobileContext } from '@/hooks/useMediaQuery';
import { CartProvider } from '@/state/cart';
import { CatalogProvider } from '@/state/catalog';
import { CheckoutProvider } from '@/state/checkout';
import { OrdersProvider } from '@/state/orders';
import { ToastProvider } from '@/state/toast';
import { UiProvider } from '@/state/ui';
import { WishlistProvider } from '@/state/wishlist';

/** المزوّدات العامة للمتجر ولوحة الإدارة. */
export function Providers({ catalog, mobile, children }: { catalog: CatalogData; mobile: boolean; children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15_000 }, mutations: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <ServerMobileContext.Provider value={mobile}>
        <CatalogProvider initial={catalog}>
          <ToastProvider>
            <UiProvider>
              <WishlistProvider>
                <CartProvider>
                  <OrdersProvider>
                    <CheckoutProvider>
                      <IconFontGate />
                      <NavigationTracker />
                      <BrandingRuntime />
                      <AmbientBackdrop />
                      {children}
                    </CheckoutProvider>
                  </OrdersProvider>
                </CartProvider>
              </WishlistProvider>
            </UiProvider>
          </ToastProvider>
        </CatalogProvider>
      </ServerMobileContext.Provider>
    </QueryClientProvider>
  );
}
