import { SEO_PAGES } from '@iris/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageMetadata } from '@/server/site';
import PolicyPage from '@/views/store/content/PolicyPage';

type Props = { params: Promise<{ topic: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(`/policies/${(await params).topic}`);
}

export default async function Page({ params }: Props) {
  if (!Object.hasOwn(SEO_PAGES.pages, `/policies/${(await params).topic}`)) notFound();
  return <PolicyPage />;
}
