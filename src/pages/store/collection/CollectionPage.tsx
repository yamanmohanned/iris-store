import { useMemo } from 'react';
import { useParams } from 'react-router';
import { useCatalog } from '@/data/catalog';
import { VIRTUAL_COLLECTIONS, virtualCollectionItems } from '@/lib/collections';
import NotFoundPage from '@/pages/store/system/NotFoundPage';
import { CollectionView } from './CollectionView';

/** صفحة القسم للديسكتوب: `/collections/:slug` (الأقسام والمنتجات من كتالوج المالك). */
export default function CollectionPage() {
  const { slug = 'all' } = useParams();
  const { visibleCategories, visibleProducts } = useCatalog();

  const meta = useMemo(() => {
    const cat = visibleCategories.find((c) => c.slug === slug);
    if (cat) {
      return {
        title: cat.title,
        description: cat.description,
        items: visibleProducts.filter((p) => p.category === cat.slug),
        breadcrumb: cat.name,
      };
    }
    const virtual = VIRTUAL_COLLECTIONS[slug];
    if (!virtual) return null;
    return {
      ...virtual,
      items: virtualCollectionItems(slug, visibleProducts),
      breadcrumb: virtual.title,
      emptyHint: slug === 'offers' ? 'لا توجد عروض حالياً — ننشر العروض الجديدة أولاً على إنستغرام' : undefined,
    };
  }, [slug, visibleCategories, visibleProducts]);

  if (!meta) return <NotFoundPage />;
  // key يعيد تهيئة حالة الفلاتر عند تغيير القسم
  return <CollectionView key={slug} {...meta} />;
}
