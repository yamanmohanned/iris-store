import { VIRTUAL_COLLECTIONS, virtualCollectionItems } from '@iris/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Responsive } from '@/components/common/Responsive';
import { getCatalog } from '@/server/api';
import { JsonLd } from '@/server/JsonLd';
import { decodeSegment } from '@/server/params';
import { pageMetadata } from '@/server/site';
import MobileCategory from '@/views/mobile/collection/MobileCategory';
import CollectionPage from '@/views/store/collection/CollectionPage';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(`/collections/${(await params).slug}`);
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const name = decodeSegment(slug);
  const catalog = await getCatalog();
  if (!catalog.visibleCategories.some((c) => c.slug === name) && !Object.hasOwn(VIRTUAL_COLLECTIONS, name)) notFound();
  const category = catalog.visibleCategories.find((c) => c.slug === name);
  const items = category
    ? catalog.visibleProducts.filter((p) => p.category === category.slug)
    : virtualCollectionItems(name, catalog.visibleProducts);
  return (
    <>
      <JsonLd path={`/collections/${slug}`} />
      {/* the list loads 12 at a time in the browser; crawlers and no-JS readers get every product link here */}
      <noscript>
        <ul>
          {items.map((p) => (
            <li key={p.id}>
              <a href={`/products/${encodeURIComponent(p.slug)}`}>{p.name}</a>
            </li>
          ))}
        </ul>
      </noscript>
      <Responsive desktop={<CollectionPage />} mobile={<MobileCategory />} />
    </>
  );
}
