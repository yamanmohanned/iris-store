import type { Metadata } from 'next';
import { Hydrated } from '@/components/app/Hydrated';
import { Responsive } from '@/components/common/Responsive';
import OrderSuccessMobile from '@/views/mobile/order/OrderSuccessMobile';
import OrderSuccessDesktop from '@/views/store/order/OrderSuccessDesktop';
import { pageMetadata } from '@/server/site';

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/order-success');

export default function Page() {
  return (
    <Hydrated need={['orders']}>
      <Responsive desktop={<OrderSuccessDesktop />} mobile={<OrderSuccessMobile />} />
    </Hydrated>
  );
}
