import type { Metadata } from 'next';
import { Responsive } from '@/components/common/Responsive';
import ContactHub from '@/views/mobile/contact/ContactHub';
import ContactPage from '@/views/store/content/ContactPage';
import { pageMetadata } from '@/server/site';

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/contact');

export default function Page() {
  return <Responsive desktop={<ContactPage />} mobile={<ContactHub />} />;
}
