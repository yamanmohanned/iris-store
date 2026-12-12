import type { Metadata } from 'next';
import { Responsive } from '@/components/common/Responsive';
import { JsonLd } from '@/server/JsonLd';
import { pageMetadata } from '@/server/site';
import MobileHome from '@/views/mobile/home/MobileHome';
import HomePage from '@/views/store/home/HomePage';

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/');

export default function Page() {
  return (
    <>
      <JsonLd path="/" />
      <Responsive desktop={<HomePage />} mobile={<MobileHome />} />
    </>
  );
}
