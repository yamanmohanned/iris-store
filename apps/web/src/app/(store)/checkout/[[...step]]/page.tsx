import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { pageMetadata } from '@/server/site';
import CheckoutPage from '@/views/checkout/CheckoutPage';

type Props = { params: Promise<{ step?: string[] }> };

/** الخطوات القديمة (/checkout/delivery …) كانت أربعاً؛ الطلب الآن صفحة واحدة، وتبقى الروابط القديمة تعمل. */
const LEGACY_STEPS = new Set(['delivery', 'payment', 'review']);

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/checkout');

export default async function Page({ params }: Props) {
  const step = (await params).step;
  if (step?.length) {
    if (step.length === 1 && LEGACY_STEPS.has(step[0])) redirect('/checkout');
    notFound();
  }
  return <CheckoutPage />;
}
