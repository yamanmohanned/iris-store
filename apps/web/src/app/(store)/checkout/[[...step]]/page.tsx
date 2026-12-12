import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageMetadata } from '@/server/site';
import CheckoutPage from '@/views/checkout/CheckoutPage';

type Props = { params: Promise<{ step?: string[] }> };

const STEPS = { '': 'contact', delivery: 'delivery', payment: 'payment', review: 'review' } as const;

export const generateMetadata = (): Promise<Metadata> => pageMetadata('/checkout');

export default async function Page({ params }: Props) {
  const path = (await params).step?.join('/') ?? '';
  if (!Object.hasOwn(STEPS, path)) notFound();
  return <CheckoutPage step={STEPS[path as keyof typeof STEPS]} />;
}
