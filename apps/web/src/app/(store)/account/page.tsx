import type { Metadata } from 'next';
import AccountHub from '@/views/account/AccountHub';
import { pageMetadata } from '@/server/site';

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/account');

export default function Page() {
  return <AccountHub />;
}
