import type { Metadata } from 'next';
import { Responsive } from '@/components/common/Responsive';
import MobileSearch from '@/views/mobile/search/MobileSearch';
import SearchPage from '@/views/store/collection/SearchPage';
import { pageMetadata } from '@/server/site';

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/search');

export default function Page() {
  return <Responsive desktop={<SearchPage />} mobile={<MobileSearch />} />;
}
