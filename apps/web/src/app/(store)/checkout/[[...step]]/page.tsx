import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { pageMetadata } from '@/server/site';
import CheckoutPage from '@/views/checkout/CheckoutPage';

type Props = { params: Promise<{ step?: string[] }> };

/** روابط الخطوات القديمة (/checkout/delivery …) تعود إلى صفحة الدفع الواحدة. */
const LEGACY_STEPS = new Set(['delivery', 'payment', 'review']);

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/checkout');

export default async function Page({ params }: Props) {
  const path = (await params).step?.join('/') ?? '';
  if (LEGACY_STEPS.has(path)) permanentRedirect('/checkout');
  if (path !== '') notFound();
  return <CheckoutPage />;
}
