import type { Metadata } from 'next';
import { Hydrated } from '@/components/app/Hydrated';
import CartRoute from '@/views/store/cart/CartRoute';
import { pageMetadata } from '@/server/site';

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/cart');

export default function Page() {
  return (
    <Hydrated need={['cart']}>
      <CartRoute />
    </Hydrated>
  );
}
