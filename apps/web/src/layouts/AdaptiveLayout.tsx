'use client';

import type { ReactNode } from 'react';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { MobileFrame } from './MobileFrame';
import { StoreLayout } from './StoreLayout';

/**
 * للصفحات التي لها تصميمان (ديسكتوب + موبايل): على الهاتف إطار الموبايل،
 * وعلى الشاشات الأكبر تخطيط المتجر.
 */
export function AdaptiveLayout({ children }: { children: ReactNode }) {
  return useIsMobile() ? <MobileFrame>{children}</MobileFrame> : <StoreLayout>{children}</StoreLayout>;
}
