/**
 * Search-engine and link-preview pages — port of PHP `inc/seo.php`.
 * Crawlers (WhatsApp, Facebook, Telegram, many bots) do not run JavaScript, so title/description/Open Graph/JSON-LD
 * are written into the HTML here from the live catalog. Any failure falls back to the untouched index.html.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service.js';
import type { Json } from '../common/fail.js';
import { empty } from '../common/validators.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';

const SITE_URL = /^https?:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i;

/** PHP `htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8')`. */
export const h = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

/** `htmlspecialchars(..., ENT_XML1 | ENT_QUOTES)`. */
const xml = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

/** PHP `rawurlencode`: everything but A-Z a-z 0-9 - _ . ~ is percent-encoded. */
export const rawurlencode = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

const num = (n: unknown) => Math.round(Number(n) || 0).toLocaleString('en-US');

export function clip(text: unknown, max = 200): string {
  const t = String(text ?? '').replace(/\s+/gu, ' ').replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
  const chars = [...t];
  if (chars.length <= max) return t;
  let cut = chars.slice(0, max);
  const at = cut.lastIndexOf(' ');
  if (at > max * 0.6) cut = cut.slice(0, at);
  return `${cut.join('').replace(/[\s،,.؛:-]+$/u, '')}…`;
}

export const absUrl = (origin: string, pathOrUrl: unknown) => {
  const v = String(pathOrUrl ?? '');
  return /^https?:\/\//i.test(v) ? v : `${origin}${v !== '' && v[0] === '/' ? '' : '/'}${v}`;
};

export const encodePath = (p: string) => {
  const out = p.split('/').map(rawurlencode).join('/');
  return out === '' ? '/' : out;
};

/** Request path as the visitor typed it: decoded, `//` collapsed, no trailing slash. */
export function requestPath(rawPath: string): string {
  let p: string;
  try {
    p = decodeURIComponent(rawPath || '/');
  } catch {
    return '/';
  }
  p = p.replace(/\/{2,}/g, '/');
  return p.length > 1 ? p.replace(/\/+$/, '') || '/' : p;
}

export interface Meta {
  status: number;
  image: string;
  path: string;
  type: 'website' | 'product';
  noindex: boolean;
  lock?: boolean;
  jsonLd: Json[];
  title: string;
  description: string;
  noscript: string;
}

/** Encodes JSON-LD for safe placement inside <script> (PHP JSON_HEX_TAG | JSON_HEX_AMP). */
const jsonLdText = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003C').replace(/>/g, '\\u003E').replace(/&/g, '\\u0026');

@Injectable()
export class SeoService {
  private pages: Json | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly catalog: CatalogService,
  ) {}

  /** Canonical origin from IRIS_SITE_URL (never the request Host), or ''. */
  siteUrl(): string {
    const url = this.config.siteUrl.replace(/\/+$/, '');
    return SITE_URL.test(url) ? url : '';
  }

  origin(hostHeader: string | undefined, https: boolean): { origin: string; configured: boolean } {
    const site = this.siteUrl();
    if (site) return { origin: site, configured: true };
    let host = (hostHeader ?? '').toLowerCase();
    if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/.test(host)) host = 'localhost';
    return { origin: `${https ? 'https' : 'http'}://${host}`, configured: false };
  }

  private async cfg(): Promise<Json> {
    if (!this.pages) {
      let decoded: Json = {};
      try {
        decoded = JSON.parse(await fs.readFile(path.join(this.config.assetsDir, 'seo-pages.json'), 'utf8'));
      } catch {
        decoded = {};
      }
      this.pages = {
        siteName: 'آيريس ستور',
        defaultTitle: 'آيريس ستور',
        defaultDescription: 'آيريس ستور — إكسسوارات',
        defaultImage: '/brand/og-image.jpg',
        pages: {},
        collections: {},
        noindexPrefixes: [],
        noindexTitles: {},
        ...decoded,
      };
    }
    return this.pages!;
  }

  private visible(catalog: Json | null): { cats: Json[]; products: Json[] } {
    const cats: Json[] = [];
    const slugs = new Set<string>();
    for (const c of Array.isArray(catalog?.categories) ? catalog!.categories : []) {
      if (c && typeof c === 'object' && 'slug' in c && empty(c.hidden)) {
        cats.push(c);
        slugs.add(String(c.slug));
      }
    }
    const products: Json[] = [];
    for (const p of Array.isArray(catalog?.products) ? catalog!.products : []) {
      if (p && typeof p === 'object' && 'slug' in p && 'category' in p && empty(p.hidden) && slugs.has(String(p.category))) products.push(p);
    }
    return { cats, products };
  }

  private productDescription(p: Json, site: string): string {
    let base = p.summary ? String(p.summary) : '';
    if (base === '' && p.content?.description?.[0] !== undefined) base = String(p.content.description[0]);
    if (base === '') base = `${p.name} من ${site}`;
    return clip(`${base} السعر ${num(p.price)} د.ع.`);
  }

  private productLinks(products: Json[]): string {
    const out = products.map((p) => `<li><a href="/products/${h(rawurlencode(String(p.slug)))}">${h(p.name)}</a> — ${num(p.price)} د.ع</li>`).join('');
    return out === '' ? '' : `<ul>${out}</ul>`;
  }

  private virtualItems(slug: string, products: Json[]): Json[] {
    return slug !== 'offers' ? products : products.filter((p) => p.oldPrice !== undefined && Math.trunc(Number(p.oldPrice)) > Math.trunc(Number(p.price)));
  }

  /** Page info for a path (mirrors `Seo` in src/lib/seo.ts, plus HTTP status and a <noscript> summary). */
  async meta(reqPath: string, catalog: Json | null, origin: string): Promise<Meta> {
    const cfg = await this.cfg();
    const site: string = cfg.siteName;
    const { cats, products } = this.visible(catalog);
    const base: Meta = {
      status: 200,
      image: cfg.defaultImage,
      path: encodePath(reqPath),
      type: 'website',
      noindex: false,
      jsonLd: [],
      title: cfg.defaultTitle,
      description: cfg.defaultDescription,
      noscript: '',
    };

    if (reqPath === '/') {
      const settings: Json = catalog?.settings && typeof catalog.settings === 'object' ? catalog.settings : {};
      const logo = settings.branding?.logo ? settings.branding.logo : '/brand/icon-512.png';
      const org: Json = { '@context': 'https://schema.org', '@type': 'Organization', name: site, url: `${origin}/`, logo: absUrl(origin, logo) };
      const handle = String(settings.instagram ?? '').replace(/^@+/, '').trim();
      if (handle !== '') org.sameAs = [`https://instagram.com/${handle}`];
      const digits = String(settings.whatsapp ?? '').replace(/\D/g, '');
      if (digits !== '') org.contactPoint = { '@type': 'ContactPoint', telephone: `+${digits}`, contactType: 'customer service', availableLanguage: 'Arabic' };
      base.jsonLd = [org, { '@context': 'https://schema.org', '@type': 'WebSite', name: site, url: `${origin}/`, inLanguage: 'ar' }];
      const links = cats.map((c) => `<li><a href="/collections/${h(rawurlencode(String(c.slug)))}">${h(c.name)}</a></li>`).join('');
      base.noscript = `<h1>${h(site)}</h1><p>${h(base.description)}</p>${links === '' ? '' : `<ul>${links}</ul>`}${this.productLinks(products)}`;
      return base;
    }

    for (const prefix of cfg.noindexPrefixes as string[]) {
      if (reqPath === prefix || reqPath.startsWith(`${prefix}/`)) {
        const name = cfg.noindexTitles[prefix] ?? '';
        base.title = name !== '' ? `${name} | ${site}` : site;
        base.noindex = true;
        return base;
      }
    }

    if (Object.hasOwn(cfg.pages, reqPath)) {
      const page = cfg.pages[reqPath];
      base.title = `${page.title} | ${site}`;
      base.description = page.description;
      base.noscript = `<h1>${h(page.title)}</h1><p>${h(page.description)}</p>`;
      return base;
    }

    let m = /^\/collections\/([^/]+)$/.exec(reqPath);
    if (m) {
      const cat = cats.find((c) => String(c.slug) === m![1]);
      if (cat) {
        const title = cat.title ? String(cat.title) : String(cat.name);
        const desc = cat.description ? String(cat.description) : `تسوّقي ${cat.name} من ${site}: توصيل لجميع محافظات العراق والدفع عند الاستلام.`;
        base.title = `${title} | ${site}`;
        base.description = clip(desc);
        if (cat.image) base.image = String(cat.image);
        base.noscript = `<h1>${h(title)}</h1><p>${h(base.description)}</p>${this.productLinks(products.filter((p) => p.category === cat.slug))}`;
        return base;
      }
      // "all products" and "offers": virtual collections the owner does not save (src/lib/collections.ts)
      const slug = m[1];
      if (Object.hasOwn(cfg.collections, slug) && cfg.collections[slug] && typeof cfg.collections[slug] === 'object') {
        const virtual = cfg.collections[slug];
        const list = this.virtualItems(slug, products);
        base.title = `${virtual.title} | ${site}`;
        base.description = virtual.description;
        base.noindex = list.length === 0;
        base.noscript = `<h1>${h(virtual.title)}</h1><p>${h(virtual.description)}</p>${this.productLinks(list)}`;
        return base;
      }
    }

    m = /^\/products\/([^/]+)$/.exec(reqPath);
    if (m) {
      const p = products.find((x) => String(x.slug) === m![1]);
      if (p) {
        let catName = site;
        let catUrl = `${origin}/`;
        for (const c of cats) {
          if (c.slug === p.category) {
            catName = String(c.name);
            catUrl = `${origin}/collections/${rawurlencode(String(c.slug))}`;
          }
        }
        const url = `${origin}${base.path}`;
        const desc = this.productDescription(p, site);
        const images: string[] = [];
        for (const img of [p.image ?? '', ...(Array.isArray(p.gallery) ? p.gallery : [])]) if (img !== '' && !images.includes(img)) images.push(img);
        base.title = `${p.name} | ${site}`;
        base.description = desc;
        base.type = 'product';
        if (p.image) base.image = String(p.image);
        base.jsonLd = [
          {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: p.name,
            description: desc,
            sku: p.sku !== undefined && p.sku !== '' ? p.sku : p.id,
            image: images.slice(0, 6).map((i) => absUrl(origin, i)),
            brand: { '@type': 'Brand', name: site },
            offers: {
              '@type': 'Offer',
              url,
              priceCurrency: 'IQD',
              price: String(Math.round(Number(p.price) || 0)),
              availability: p.stock !== undefined && Number(p.stock) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
              itemCondition: 'https://schema.org/NewCondition',
            },
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: site, item: `${origin}/` },
              { '@type': 'ListItem', position: 2, name: catName, item: catUrl },
              { '@type': 'ListItem', position: 3, name: p.name, item: url },
            ],
          },
        ];
        const img = p.image ? `<img src="${h(absUrl(origin, p.image))}" alt="${h(p.name)}" width="320">` : '';
        base.noscript = `<h1>${h(p.name)}</h1>${img}<p>${h(desc)}</p>`;
        return base;
      }
    }

    base.status = 404;
    base.noindex = true;
    base.title = `الصفحة غير موجودة | ${site}`;
    return base;
  }

  /** index.html with the page's tags written into <head> and a text summary inside <noscript>. */
  async render(html: string, m: Meta, origin: string): Promise<string> {
    const cfg = await this.cfg();
    const url = `${origin}${m.path}`;
    const image = absUrl(origin, m.image);
    let out = html
      .replace(/<title>.*?<\/title>\s*/su, '')
      .replace(/<meta\s+name="(?:description|twitter:[^"]*)"[^>]*>\s*/gi, '')
      .replace(/<meta\s+property="og:[^"]*"[^>]*>\s*/gi, '');

    const block = [
      `<title>${h(m.title)}</title>`,
      `<meta name="description" content="${h(m.description)}" />`,
      `<meta property="og:type" content="${m.type === 'product' ? 'product' : 'website'}" />`,
      '<meta property="og:locale" content="ar_IQ" />',
      `<meta property="og:site_name" content="${h(cfg.siteName)}" />`,
      `<meta property="og:title" content="${h(m.title)}" />`,
      `<meta property="og:description" content="${h(m.description)}" />`,
      `<meta property="og:url" content="${h(url)}" />`,
      `<meta property="og:image" content="${h(image)}" />`,
      '<meta name="twitter:card" content="summary_large_image" />',
      `<meta name="twitter:title" content="${h(m.title)}" />`,
      `<meta name="twitter:description" content="${h(m.description)}" />`,
      `<meta name="twitter:image" content="${h(image)}" />`,
      m.noindex ? `<meta name="robots" content="noindex, nofollow" data-seo${m.lock ? ' data-seo-lock' : ''} />` : `<link rel="canonical" href="${h(url)}" data-seo />`,
      ...m.jsonLd.map((d) => `<script type="application/ld+json" data-seo>${jsonLdText(d)}</script>`),
    ];
    const pos = out.search(/<\/head>/i);
    if (pos >= 0) out = `${out.slice(0, pos)}    ${block.join('\n    ')}\n  ${out.slice(pos)}`;
    if (m.noscript !== '') {
      const summary = `<div dir="rtl">${m.noscript}</div>`;
      out = out.replace(/<noscript>.*?<\/noscript>/su, () => `<noscript>${summary}</noscript>`);
    }
    return out;
  }

  robots(): string {
    const site = this.siteUrl();
    if (site === '') {
      return '# IRIS_SITE_URL غير مضبوط — الفهرسة متوقفة عمداً حتى يُضبط النطاق\nUser-agent: *\nDisallow: /\n';
    }
    // /api/ is closed to crawlers except the catalog: Googlebot needs it to render the page as visitors see it
    return `User-agent: *\nDisallow: /admin\nDisallow: /api/\nAllow: /api/index.php?r=catalog$\n\nSitemap: ${site}/sitemap.xml\n`;
  }

  async sitemap(hostHeader: string | undefined, https: boolean): Promise<{ xml: string; configured: boolean }> {
    const { origin, configured } = this.origin(hostHeader, https);
    const catalog = await this.catalog.current();
    const { cats, products } = this.visible(catalog as Json | null);
    const cfg = await this.cfg();
    let lastmod = '';
    const stamp = (catalog as Json | null)?.updatedAt;
    const d = typeof stamp === 'string' ? /^\d{4}-\d{2}-\d{2}/.exec(stamp) : null;
    if (d) lastmod = `<lastmod>${d[0]}</lastmod>`;
    const urls = [`<url><loc>${xml(`${origin}/`)}</loc>${lastmod}</url>`];
    for (const p of Object.keys(cfg.pages)) urls.push(`<url><loc>${xml(origin + p)}</loc></url>`);
    for (const c of cats) {
      const img = c.image ? `<image:image><image:loc>${xml(absUrl(origin, c.image))}</image:loc></image:image>` : '';
      urls.push(`<url><loc>${xml(`${origin}/collections/${rawurlencode(String(c.slug))}`)}</loc>${lastmod}${img}</url>`);
    }
    const catSlugs = new Set(cats.map((c) => String(c.slug)));
    for (const slug of Object.keys(cfg.collections)) {
      if (!catSlugs.has(slug) && this.virtualItems(slug, products).length) urls.push(`<url><loc>${xml(`${origin}/collections/${rawurlencode(slug)}`)}</loc>${lastmod}</url>`);
    }
    for (const p of products) {
      const seen = new Set<string>();
      let img = '';
      for (const i of [p.image ?? '', ...(Array.isArray(p.gallery) ? p.gallery : [])]) {
        if (i !== '' && !seen.has(i) && seen.size < 5) {
          seen.add(i);
          img += `<image:image><image:loc>${xml(absUrl(origin, i))}</image:loc></image:image>`;
        }
      }
      urls.push(`<url><loc>${xml(`${origin}/products/${rawurlencode(String(p.slug))}`)}</loc>${lastmod}${img}</url>`);
    }
    return {
      configured,
      xml: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>\n`,
    };
  }
}
