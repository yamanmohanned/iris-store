import { VIRTUAL_COLLECTIONS, virtualCollectionItems } from './collections.js';
import { contactLinks } from './contact.js';
import type { CatalogSnapshot } from './catalog.js';
import seoPages from './seo-pages.json' with { type: 'json' };
import type { Product } from './types.js';

/**
 * عنوان الصفحة ووصفها وبطاقة المشاركة والبيانات المنظمة لكل مسار.
 * تُبنى على الخادم (Next.js) فتصل داخل HTML — واتساب وفيسبوك وتيليغرام وبعض الزواحف لا تشغّل JavaScript.
 */

export const SEO_PAGES = seoPages;

export interface Seo {
  title: string;
  description: string;
  /** مسار الصورة (نسبي أو مطلق) */
  image: string;
  /** المسار المعتمد (canonical) بلا نطاق */
  path: string;
  type: 'website' | 'product';
  noindex: boolean;
  jsonLd: Array<Record<string, unknown>>;
}

const SITE = seoPages.siteName;

/** وصف مناسب لنتيجة البحث: يقتطع عند حد كلمة. */
export function clip(text: string, max = 200): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return (at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s،,.؛:-]+$/, '') + '…';
}

export function absoluteUrl(origin: string, pathOrUrl: string): string {
  return /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : origin + (pathOrUrl.startsWith('/') ? '' : '/') + pathOrUrl;
}

function normalizePath(pathname: string): string {
  const p = pathname.replace(/\/{2,}/g, '/');
  return p.length > 1 ? p.replace(/\/+$/, '') : p || '/';
}

function productDescription(p: Product): string {
  const base = p.summary || p.content?.description?.[0] || `${p.name} من ${SITE}`;
  return clip(`${base} السعر ${Math.round(p.price).toLocaleString('en-US')} د.ع.`);
}

function productJsonLd(p: Product, origin: string, url: string, categoryName: string, categoryUrl: string): Array<Record<string, unknown>> {
  const images = [p.image, ...(p.gallery ?? [])].filter(Boolean);
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: p.name,
      description: productDescription(p),
      sku: p.sku || p.id,
      image: [...new Set(images)].slice(0, 6).map((i) => absoluteUrl(origin, i)),
      brand: { '@type': 'Brand', name: SITE },
      offers: {
        '@type': 'Offer',
        url,
        priceCurrency: 'IQD',
        price: String(Math.round(p.price)),
        availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        itemCondition: 'https://schema.org/NewCondition',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: SITE, item: origin + '/' },
        { '@type': 'ListItem', position: 2, name: categoryName, item: categoryUrl },
        { '@type': 'ListItem', position: 3, name: p.name, item: url },
      ],
    },
  ];
}

function homeJsonLd(catalog: CatalogSnapshot, origin: string): Array<Record<string, unknown>> {
  const c = contactLinks(catalog.settings);
  const logo = catalog.settings.branding?.logo || '/brand/icon-512.png';
  const org: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE,
    url: origin + '/',
    logo: absoluteUrl(origin, logo),
  };
  if (c.instagram) org.sameAs = [c.instagram];
  const digits = (catalog.settings.whatsapp ?? '').replace(/\D/g, '');
  if (digits)
    org.contactPoint = { '@type': 'ContactPoint', telephone: '+' + digits, contactType: 'customer service', availableLanguage: 'Arabic' };
  return [org, { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE, url: origin + '/', inLanguage: 'ar' }];
}

const NOT_FOUND = { title: `الصفحة غير موجودة | ${SITE}`, description: seoPages.defaultDescription };

/** المعلومات المناسبة لمسار المتجر الحالي. */
export function buildSeo(pathname: string, catalog: CatalogSnapshot, origin: string): Seo {
  const path = normalizePath(pathname);
  const base = { image: seoPages.defaultImage, path, type: 'website' as const, jsonLd: [] as Array<Record<string, unknown>> };

  const hidden = seoPages.noindexPrefixes.find((p) => path === p || path.startsWith(p + '/'));
  if (hidden) {
    const name = (seoPages.noindexTitles as Record<string, string>)[hidden];
    return { ...base, title: name ? `${name} | ${SITE}` : SITE, description: seoPages.defaultDescription, noindex: true };
  }

  if (path === '/') {
    return {
      ...base,
      title: seoPages.defaultTitle,
      description: seoPages.defaultDescription,
      noindex: false,
      jsonLd: homeJsonLd(catalog, origin),
    };
  }

  const page = (seoPages.pages as Record<string, { title: string; description: string }>)[path];
  if (page) return { ...base, title: `${page.title} | ${SITE}`, description: page.description, noindex: false };

  const collection = /^\/collections\/([^/]+)$/.exec(path);
  if (collection) {
    const slug = safeDecode(collection[1]);
    const cat = catalog.visibleCategories.find((c) => c.slug === slug);
    if (cat) {
      const title = cat.title || cat.name;
      return {
        ...base,
        title: `${title} | ${SITE}`,
        description: clip(cat.description || `تسوّقي ${cat.name} من ${SITE}: توصيل لجميع محافظات العراق والدفع عند الاستلام.`),
        image: cat.image || base.image,
        noindex: false,
      };
    }
    const virtual = VIRTUAL_COLLECTIONS[slug];
    if (virtual) {
      // «العروض» بلا قطع مخفّضة صفحة فارغة: تبقى متاحة لكن لا تُفهرس (نفس iris_seo_meta)
      const empty = virtualCollectionItems(slug, catalog.visibleProducts).length === 0;
      return { ...base, title: `${virtual.title} | ${SITE}`, description: virtual.description, noindex: empty };
    }
  }

  const product = /^\/products\/([^/]+)$/.exec(path);
  if (product) {
    const slug = safeDecode(product[1]);
    const p = catalog.visibleProducts.find((x) => x.slug === slug);
    if (p) {
      const cat = catalog.visibleCategories.find((c) => c.slug === p.category);
      const categoryName = cat?.name ?? SITE;
      return {
        ...base,
        title: `${p.name} | ${SITE}`,
        description: productDescription(p),
        image: p.image || base.image,
        type: 'product',
        noindex: false,
        jsonLd: productJsonLd(p, origin, origin + path, categoryName, origin + (cat ? `/collections/${cat.slug}` : '/')),
      };
    }
  }

  return { ...base, ...NOT_FOUND, noindex: true };
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
