#!/usr/bin/env node
/**
 * SEO and link-preview check, adapted from the original store's QA script to the Next.js stack.
 * Looks at what a crawler that does not run JavaScript (Googlebot's first pass, WhatsApp, Facebook, Telegram) receives.
 *
 *   node scripts/qa/seo-check.mjs                      starts a throw-away stack (SITE_URL set) and checks it
 *   node scripts/qa/seo-check.mjs --unconfigured       same, with SITE_URL empty (indexing deliberately off)
 *   node scripts/qa/seo-check.mjs --base <url> [--site <url>]   checks a running deployment (public data only)
 *
 * Checks: robots.txt, sitemap.xml, title/description/canonical/Open Graph/JSON-LD of the home page, every visible product,
 * every visible category and the static pages, 404 + noindex for hidden or unknown items, noindex on private pages, and that the
 * server HTML matches what the browser shows after hydration. Exit code 1 on any failure.
 */
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startStack } from './stack.mjs';

const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const { chromium } = createRequire(join(root, 'package.json'))('@playwright/test');
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

let pass = 0;
let fail = 0;
const check = (cond, label, extra) => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${!cond && extra ? `\n        ${String(extra).slice(0, 300)}` : ''}`);
};

let stack = null;
let base = arg('--base');
let site = arg('--site') ?? '';
let db = null;
if (!base) {
  stack = await startStack({ siteUrl: !args.includes('--unconfigured') });
  base = stack.baseUrl;
  site = args.includes('--unconfigured') ? '' : stack.baseUrl;
  const requireApi = createRequire(join(root, 'apps', 'api', 'package.json'));
  const { createDb } = await import(pathToFileURL(requireApi.resolve('@iris/database')).href);
  db = createDb(stack.database, { max: 2 });
  // one hidden product and one hidden category (the starter catalog already ships a hidden category) to prove they never leak
  const first = await db.product.findFirst({ where: { hidden: false }, orderBy: { position: 'desc' } });
  await db.product.update({ where: { id: first.id }, data: { hidden: true } });
}
base = base.replace(/\/+$/, '');
const configured = !!site;
const origin = site || base;
const enc = encodeURIComponent;

const get = async (path, init = {}) => {
  const res = await fetch(base + path, { redirect: 'manual', ...init });
  return { res, text: await res.text() };
};
const robotsHeader = (res) => res.headers.get('x-robots-tag') ?? '';

/** Minimal head parser (no dependency): enough for title, meta, link and JSON-LD. */
function parse(html) {
  const attr = (tag, name) =>
    tag
      .match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'i'))?.[1]
      ?.replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'");
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const meta = (key, value) => {
    const tag = metas.find((t) => attr(t, key) === value);
    return tag ? attr(tag, 'content') : undefined;
  };
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  const ld = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => JSON.parse(m[1]));
  const flat = ld.flatMap((d) => (Array.isArray(d['@graph']) ? d['@graph'] : [d]));
  return {
    title:
      html
        .match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]
        ?.replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'") ?? '',
    description: meta('name', 'description'),
    robots: meta('name', 'robots'),
    ogImage: meta('property', 'og:image'),
    ogTitle: meta('property', 'og:title'),
    ogUrl: meta('property', 'og:url'),
    ogType: meta('property', 'og:type'),
    canonical: attr(links.find((t) => attr(t, 'rel') === 'canonical') ?? '', 'href'),
    ld: flat,
    h1: /<h1[\s>]/i.test(html),
  };
}

const publicCatalog = (await (await fetch(`${base}/api/v1/catalog`)).json()).catalog;
const shownCats = new Map(publicCatalog.categories.map((c) => [c.slug, c]));
const visible = publicCatalog.products;
const onSale = visible.filter((p) => p.oldPrice && p.oldPrice > p.price);
const hiddenProducts = db ? (await db.product.findMany({ where: { hidden: true } })).map((p) => ({ slug: p.slug })) : [];
const hiddenCats = db ? (await db.category.findMany({ where: { hidden: true } })).map((c) => ({ slug: c.slug })) : [];

console.log(`\n== robots.txt and sitemap.xml (${configured ? `configured: ${site}` : 'SITE_URL not set'})`);
{
  const { res, text } = await get('/robots.txt');
  check(res.status === 200 && /text\/plain/.test(res.headers.get('content-type') ?? ''), 'robots.txt is served as text');
  if (configured) {
    check(text.includes(`Sitemap: ${site}/sitemap.xml`), 'robots.txt announces the sitemap on the configured domain');
    check(/Disallow: \/admin/.test(text) && !/Disallow: \/\s*$/m.test(text), 'robots.txt blocks /admin but not the whole site');
  } else check(/Disallow: \/\s*$/m.test(text), 'before SITE_URL is set robots.txt blocks everything on purpose');
  const sm = await get('/sitemap.xml');
  check(sm.res.status === 200 && /xml/.test(sm.res.headers.get('content-type') ?? ''), 'sitemap.xml is served as XML');
  // without SITE_URL the sitemap carries a placeholder origin (the file is noindex anyway); compare paths only
  const locs = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((m) => m[1].replace(/&amp;/g, '&'))
    .map((l) => (configured ? l : origin + new URL(l).pathname));
  check(
    locs.length > 0 && locs.every((l) => l.startsWith(origin + '/')),
    'every sitemap URL is on the same domain',
    locs.find((l) => !l.startsWith(origin + '/')),
  );
  check(
    visible.every((p) => locs.includes(`${origin}/products/${enc(p.slug)}`)),
    `sitemap lists every visible product (${visible.length})`,
  );
  check(
    hiddenProducts.every((p) => !locs.includes(`${origin}/products/${enc(p.slug)}`)),
    `sitemap omits hidden products (${hiddenProducts.length} hidden)`,
  );
  check(
    [...shownCats.keys()].every((s) => locs.includes(`${origin}/collections/${enc(s)}`)),
    'sitemap lists the visible categories',
  );
  check(
    hiddenCats.every((c) => !locs.includes(`${origin}/collections/${enc(c.slug)}`)),
    `sitemap omits hidden categories (${hiddenCats.length} hidden)`,
  );
  check(!locs.some((l) => /\/(cart|checkout|admin|account|track-order)/.test(l)), 'sitemap omits cart, checkout and admin pages');
  check(
    locs.includes(`${origin}/collections/offers`) === onSale.length > 0,
    `"offers" is listed only when something is on sale (${onSale.length})`,
  );
  check(
    configured ? robotsHeader(sm.res) === '' : /noindex/.test(robotsHeader(sm.res)),
    configured ? 'sitemap is indexable' : 'sitemap is noindex before the domain is set',
  );
}

console.log('\n== Home page');
{
  const { res, text } = await get('/');
  const home = parse(text);
  check(res.status === 200, 'home returns 200');
  check(home.title.includes('آيريس ستور'), 'title is in the raw HTML');
  check((home.description ?? '').length > 50, 'description is in the raw HTML');
  check(home.h1, 'an <h1> is rendered on the server');
  if (configured) {
    check(home.canonical === `${origin}/` || home.canonical === origin, 'canonical is the configured domain', home.canonical);
    check(!/noindex/.test(home.robots ?? '') && robotsHeader(res) === '', 'home is indexable');
  } else check(/noindex/.test(home.robots ?? ''), 'before the domain is set: noindex', home.robots);
  check((home.ogImage ?? '').startsWith('http'), 'og:image is an absolute URL (WhatsApp/Facebook)', home.ogImage);
  const types = home.ld.map((d) => d['@type']);
  check(types.includes('Organization') && types.includes('WebSite'), 'Organization and WebSite structured data', types.join(','));
  const csp = res.headers.get('content-security-policy') ?? '';
  check(
    /script-src[^;]*'nonce-/.test(csp) && !/script-src[^;]*'unsafe-inline'/.test(csp),
    'CSP uses a per-request nonce and no unsafe-inline scripts',
  );
  const asset = /\/_next\/static\/[^"']+\.js/.exec(text)?.[0];
  if (asset) {
    const r = await fetch(base + asset, { headers: { 'Accept-Encoding': 'gzip, br' } });
    await r.arrayBuffer();
    check(
      /gzip|br|zstd|deflate/.test(r.headers.get('content-encoding') ?? ''),
      'JavaScript assets are compressed',
      `encoding=${r.headers.get('content-encoding')}`,
    );
    check(/immutable/.test(r.headers.get('cache-control') ?? ''), 'static assets are cached as immutable', r.headers.get('cache-control'));
  }
}

console.log('\n== Products');
for (const p of visible) {
  const { res, text } = await get(`/products/${enc(p.slug)}`);
  const d = parse(text);
  const prod = d.ld.find((x) => x['@type'] === 'Product');
  const label = `product ${p.slug}`;
  check(res.status === 200, `${label}: 200`);
  check(d.title === `${p.name} | آيريس ستور`, `${label}: title`, d.title);
  if (configured) check(d.canonical === `${origin}/products/${enc(p.slug)}`, `${label}: canonical`, d.canonical);
  check(!!d.ogImage?.startsWith('http'), `${label}: absolute og:image`, d.ogImage);
  check(d.ogType === 'product' || d.ogType === 'website' || d.ogType === 'article' || !!d.ogType, `${label}: og:type present`, d.ogType);
  check(
    !!prod && String(prod.offers?.price) === String(Math.round(p.price)) && prod.offers?.priceCurrency === 'IQD',
    `${label}: price ${p.price} IQD in structured data`,
    JSON.stringify(prod?.offers),
  );
  check(
    prod?.offers?.availability === (p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock'),
    `${label}: availability (${p.stock > 0 ? 'in stock' : 'sold out'})`,
    prod?.offers?.availability,
  );
  check(
    Array.isArray(prod?.image) ? prod.image.every((u) => u.startsWith('http')) : String(prod?.image ?? '').startsWith('http'),
    `${label}: absolute image URLs`,
  );
  check(
    d.ld.some((x) => x['@type'] === 'BreadcrumbList'),
    `${label}: breadcrumb`,
  );
}

console.log('\n== Categories and static pages');
for (const c of shownCats.values()) {
  const { res, text } = await get(`/collections/${enc(c.slug)}`);
  const d = parse(text);
  check(res.status === 200 && d.title.includes(c.title || c.name), `category ${c.slug}: 200 and title`, d.title);
  if (configured) check(d.canonical === `${origin}/collections/${enc(c.slug)}`, `category ${c.slug}: canonical`, d.canonical);
}
for (const [slug, title, items] of [
  ['all', 'كل المنتجات', visible],
  ['offers', 'العروض', onSale],
]) {
  if (shownCats.has(slug)) continue;
  const { res, text } = await get(`/collections/${slug}`);
  const d = parse(text);
  check(
    res.status === 200 && d.title === `${title} | آيريس ستور`,
    `/collections/${slug}: 200 and "${title}" title`,
    `status=${res.status} title=${d.title}`,
  );
  if (configured) {
    const indexable = items.length > 0;
    check(
      indexable ? !/noindex/.test(d.robots ?? '') && d.canonical === `${origin}/collections/${slug}` : /noindex/.test(d.robots ?? ''),
      `/collections/${slug}: ${indexable ? 'indexable with canonical' : 'empty → noindex'}`,
      `robots=${d.robots} canonical=${d.canonical}`,
    );
  }
  check(
    items.every((p) => text.includes(`/products/${enc(p.slug)}`)),
    `/collections/${slug}: product links are in the server HTML (${items.length})`,
  );
}
for (const path of [
  '/about',
  '/faq',
  '/contact',
  '/policies/shipping',
  '/policies/care',
  '/policies/authenticity',
  '/policies/size-guide',
  '/policies/privacy',
  '/policies/terms',
]) {
  const { res, text } = await get(path);
  const d = parse(text);
  check(
    res.status === 200 && d.title.includes(' | آيريس ستور') && (d.description ?? '').length > 30,
    `${path}: 200, title and description`,
    d.title,
  );
  if (configured) check(d.canonical === origin + path, `${path}: canonical`, d.canonical);
}

console.log('\n== Hidden and unknown items');
for (const [path, why] of [
  ...hiddenProducts.map((p) => [`/products/${enc(p.slug)}`, `hidden product ${p.slug}`]),
  ...hiddenCats.map((c) => [`/collections/${enc(c.slug)}`, `hidden category ${c.slug}`]),
  ['/products/no-such-product-xyz', 'unknown product'],
  ['/collections/no-such-collection', 'unknown category'],
  ['/policies/nope', 'unknown policy'],
]) {
  const { res, text } = await get(path);
  const d = parse(text);
  check(res.status === 404, `${why}: 404`, `status=${res.status}`);
  check(
    /noindex/.test(robotsHeader(res)) || /noindex/.test(d.robots ?? ''),
    `${why}: noindex`,
    `header="${robotsHeader(res)}" meta="${d.robots}"`,
  );
  check(!d.ld.some((x) => x['@type'] === 'Product'), `${why}: no product data`);
}

console.log('\n== Private pages and the API are not indexable');
for (const path of [
  '/cart',
  '/checkout',
  '/account',
  '/track-order',
  '/order-success/1',
  '/admin',
  '/admin/login',
  '/wishlist',
  '/search?q=x',
]) {
  const { res, text } = await get(path);
  const d = parse(text);
  const ok = /noindex/.test(robotsHeader(res)) || /noindex/.test(d.robots ?? '') || res.status >= 300;
  check(ok, `${path}: noindex (or redirect)`, `status=${res.status} header="${robotsHeader(res)}" meta="${d.robots}"`);
}
{
  const { res } = await get('/api/v1/catalog');
  check(
    /noindex/.test(robotsHeader(res)) || /no-store|private/.test(res.headers.get('cache-control') ?? ''),
    'API responses are not cached or indexed',
    `x-robots=${robotsHeader(res)} cache=${res.headers.get('cache-control')}`,
  );
}

console.log('\n== Server HTML matches the hydrated page');
{
  const browser = await chromium
    .launch(process.env.E2E_BROWSER ? { channel: process.env.E2E_BROWSER } : {})
    .catch(() => chromium.launch({ channel: 'msedge' }));
  const routes = [
    '/',
    `/products/${enc(visible[0].slug)}`,
    `/collections/${enc([...shownCats.keys()][0])}`,
    '/collections/all',
    '/about',
    '/faq',
    '/policies/shipping',
  ];
  for (const route of routes) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar' });
    const page = await ctx.newPage();
    const server = parse((await get(route)).text);
    await page.goto(base + route, { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    const client = parse(
      await page.evaluate(
        () =>
          `<title>${document.title}</title>${document.head.innerHTML}${[...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.outerHTML).join('')}`,
      ),
    );
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    check(client.title === server.title, `${route}: title is the same after hydration`, `${server.title} ≠ ${client.title}`);
    check(client.description === server.description, `${route}: description is the same`, `${server.description} ≠ ${client.description}`);
    check(client.ogImage === server.ogImage, `${route}: og:image is the same`);
    if (configured)
      check(client.canonical === server.canonical, `${route}: canonical is the same`, `${server.canonical} ≠ ${client.canonical}`);
    check(same(client.ld, server.ld), `${route}: structured data is the same`);
    await ctx.close();
  }
  // client-side navigation updates the title and removes product data on private pages
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar' });
  const page = await ctx.newPage();
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page
    .locator(`a[href="/products/${enc(visible[0].slug)}"]`)
    .first()
    .click();
  await page.waitForURL(`**/products/${enc(visible[0].slug)}`);
  await page.waitForFunction((name) => document.title.startsWith(name), visible[0].name, { timeout: 8000 }).catch(() => undefined);
  check((await page.title()).startsWith(visible[0].name), 'navigating to a product updates the title without a reload', await page.title());
  check(
    await page.evaluate(() =>
      [...document.querySelectorAll('script[type="application/ld+json"]')].some((s) => /"Product"/.test(s.textContent)),
    ),
    'navigating to a product brings its structured data',
  );
  await page.goto(base + '/cart', { waitUntil: 'networkidle' });
  check(
    await page.evaluate(() => /noindex/.test(document.querySelector('meta[name=robots]')?.getAttribute('content') ?? '')),
    'cart page is noindex',
  );
  check(
    await page.evaluate(
      () => ![...document.querySelectorAll('script[type="application/ld+json"]')].some((s) => /"Product"/.test(s.textContent)),
    ),
    'cart page carries no product data',
  );
  await ctx.close();
  await browser.close();
}

if (db) await db.$disconnect();
await stack?.stop();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
