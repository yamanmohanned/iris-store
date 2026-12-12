import 'server-only';

import { buildCatalog, type CatalogData, type CatalogSnapshot } from '@iris/shared';
import { headers } from 'next/headers';
import { cache } from 'react';

const API = process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000';

/** الكتالوج العام لهذا الطلب (مرة واحدة مهما قرأه المخطط والصفحة وبيانات SEO). */
export const getCatalogData = cache(async (): Promise<CatalogData> => {
  // عنوان الزائر (كما يضعه الوسيط) حتى يحتسب حد الطلبات لكل زائر لا لخادم الواجهة كله
  const visitor = (await headers()).get('x-forwarded-for')?.split(',').pop()?.trim();
  const res = await fetch(`${API}/api/v1/catalog`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
    headers: visitor ? { 'x-forwarded-for': visitor } : {},
  });
  if (!res.ok) throw new Error(`Catalog request failed (${res.status})`);
  const data = (await res.json()) as { catalog: CatalogData };
  return data.catalog;
});

export const getCatalog = cache(async (): Promise<CatalogSnapshot> => buildCatalog(await getCatalogData()));
