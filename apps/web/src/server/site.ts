import 'server-only';

import { absoluteUrl, buildSeo, type Seo } from '@iris/shared';
import type { Metadata } from 'next';
import { getCatalog } from './api';

/** عنوان المتجر العام (https://example.com). فارغ = لم يُحدَّد النطاق بعد: لا فهرسة. */
export const siteUrl = () => (process.env.SITE_URL ?? '').replace(/\/+$/, '');

const origin = () => siteUrl() || 'http://localhost:3000';

export async function seoFor(pathname: string): Promise<Seo> {
  return buildSeo(pathname, await getCatalog(), origin());
}

export async function pageMetadata(pathname: string): Promise<Metadata> {
  const seo = await seoFor(pathname);
  const index = !seo.noindex && !!siteUrl() && process.env.SITE_NOINDEX !== 'true';
  const url = absoluteUrl(origin(), seo.path);
  const image = absoluteUrl(origin(), seo.image);
  return {
    title: { absolute: seo.title },
    description: seo.description,
    alternates: seo.noindex ? undefined : { canonical: url },
    robots: index ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      type: 'website',
      locale: 'ar_IQ',
      siteName: 'آيريس ستور',
      title: seo.title,
      description: seo.description,
      url,
      images: [{ url: image }],
    },
    twitter: { card: 'summary_large_image', title: seo.title, description: seo.description, images: [image] },
  };
}
