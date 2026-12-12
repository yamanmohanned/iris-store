import { getProduct, isProductVisible } from '@iris/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Responsive } from '@/components/common/Responsive';
import { getCatalog } from '@/server/api';
import { JsonLd } from '@/server/JsonLd';
import { decodeSegment } from '@/server/params';
import { pageMetadata } from '@/server/site';
import ProductMobile from '@/views/mobile/product/ProductMobile';
import ProductPage from '@/views/store/product/ProductPage';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(`/products/${(await params).slug}`);
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const catalog = await getCatalog();
  const product = getProduct(catalog, decodeSegment(slug));
  if (!product || !isProductVisible(catalog, product)) notFound();
  return (
    <>
      <JsonLd path={`/products/${slug}`} />
      <Responsive desktop={<ProductPage />} mobile={<ProductMobile />} />
    </>
  );
}
