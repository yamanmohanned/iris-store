import type { ReactNode } from 'react';
import { AdaptiveLayout } from '@/layouts/AdaptiveLayout';

export default function Layout({ children }: { children: ReactNode }) {
  return <AdaptiveLayout>{children}</AdaptiveLayout>;
}
