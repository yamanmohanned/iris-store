import type { Metadata } from 'next';
import { Hydrated } from '@/components/app/Hydrated';
import TrackOrderPage from '@/views/store/order/TrackOrderPage';
import { pageMetadata } from '@/server/site';

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/account/orders');

export default function Page() {
  return (
    <Hydrated need={['orders']}>
      <TrackOrderPage />
    </Hydrated>
  );
}
