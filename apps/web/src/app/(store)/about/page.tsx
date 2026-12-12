import type { Metadata } from 'next';
import AboutPage from '@/views/store/content/AboutPage';
import { pageMetadata } from '@/server/site';

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/about');

export default function Page() {
  return <AboutPage />;
}
