import type { Metadata } from 'next';
import { Hydrated } from '@/components/app/Hydrated';
import WishlistPage from '@/views/store/account/WishlistPage';
import { pageMetadata } from '@/server/site';

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/wishlist');

export default function Page() {
  return (
    <Hydrated need={['wishlist']}>
      <WishlistPage />
    </Hydrated>
  );
}
