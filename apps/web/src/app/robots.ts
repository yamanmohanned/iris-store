import type { MetadataRoute } from 'next';
import { siteUrl } from '@/server/site';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  const site = siteUrl();
  if (!site || process.env.SITE_NOINDEX === 'true') return { rules: { userAgent: '*', disallow: '/' } };
  return { rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/api/'] }, sitemap: `${site}/sitemap.xml` };
}
