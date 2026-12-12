import { VIRTUAL_COLLECTIONS, virtualCollectionItems, SEO_PAGES, absoluteUrl } from '@iris/shared';
import { getCatalog } from '@/server/api';
import { siteUrl } from '@/server/site';

export const dynamic = 'force-dynamic';

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);

/** خريطة الموقع من الكتالوج الحي (الصفحات الظاهرة وصورها). */
export async function GET() {
  const origin = siteUrl() || 'http://localhost:3000';
  const catalog = await getCatalog();
  const day = /^\d{4}-\d{2}-\d{2}/.exec(catalog.updatedAt ?? '')?.[0];
  const lastmod = day ? `<lastmod>${day}</lastmod>` : '';
  const entry = (path: string, images: string[] = [], mod = lastmod) =>
    `<url><loc>${xml(origin + path)}</loc>${mod}${images
      .map((i) => `<image:image><image:loc>${xml(absoluteUrl(origin, i))}</image:loc></image:image>`)
      .join('')}</url>`;

  const urls = [entry('/'), ...Object.keys(SEO_PAGES.pages).map((p) => entry(p, [], ''))];
  for (const c of catalog.visibleCategories) urls.push(entry(`/collections/${encodeURIComponent(c.slug)}`, c.image ? [c.image] : []));
  // «كل المنتجات» و«العروض» حين فيهما قطع، ما لم يحمل قسم حقيقي المعرّف نفسه (أُدرج أعلاه)
  const slugs = new Set<string>(catalog.visibleCategories.map((c) => c.slug));
  for (const slug of Object.keys(VIRTUAL_COLLECTIONS)) {
    if (!slugs.has(slug) && virtualCollectionItems(slug, catalog.visibleProducts).length) urls.push(entry(`/collections/${slug}`));
  }
  for (const p of catalog.visibleProducts) {
    const images = [...new Set([p.image, ...(p.gallery ?? [])].filter(Boolean))].slice(0, 5);
    urls.push(entry(`/products/${encodeURIComponent(p.slug)}`, images));
  }

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8', ...(siteUrl() ? {} : { 'X-Robots-Tag': 'noindex' }) } },
  );
}
