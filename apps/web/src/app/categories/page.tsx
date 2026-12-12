import type { Metadata } from 'next';
import { MobileFrame } from '@/layouts/MobileFrame';
import { pageMetadata } from '@/server/site';
import CategoriesTab from '@/views/mobile/categories/CategoriesTab';

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/categories');

export default function Page() {
  return (
    <MobileFrame>
      <CategoriesTab />
    </MobileFrame>
  );
}
