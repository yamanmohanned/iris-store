import type { Metadata } from 'next';
import FaqPage from '@/views/store/content/FaqPage';
import { pageMetadata } from '@/server/site';

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/faq');

export default function Page() {
  return <FaqPage />;
}
