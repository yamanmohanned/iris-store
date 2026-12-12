'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { AdminPage, Card, EmptyState, Notice } from '@/components/admin/ui';
import { useCatalog } from '@/data/catalog';
import { LOW_STOCK, stockSummary } from '@iris/shared';
import { cn } from '@/lib/cn';
import { formatIQD, formatNumber } from '@iris/shared';

type Filter = 'all' | 'out' | 'low' | 'hidden';

/** المخزون الفعلي من الكتالوج: الكمية المسجّلة لكل منتج، وقيمتها بسعر البيع الحالي (لا بسعر التكلفة). */
export default function InventoryInsights() {
  const catalog = useCatalog();
  const [filter, setFilter] = useState<Filter>('all');
  const stock = useMemo(() => stockSummary(catalog.products), [catalog.products]);
  const names = useMemo(() => new Map(catalog.categories.map((c) => [c.slug, c.name])), [catalog.categories]);

  const rows = useMemo(() => {
    const list = catalog.products.filter((p) => {
      if (filter === 'out') return p.stock <= 0;
      if (filter === 'low') return p.stock > 0 && p.stock <= LOW_STOCK;
      if (filter === 'hidden') return Boolean(p.hidden);
      return true;
    });
    return [...list].sort((a, b) => a.stock - b.stock);
  }, [catalog.products, filter]);

  const tabs: Array<[Filter, string, number]> = [
    ['all', 'الكل', stock.products],
    ['out', 'نفدت', stock.out],
    ['low', 'قليلة', stock.low],
    ['hidden', 'مسودات مخفية', stock.hidden],
  ];

  return (
    <AdminPage title="المخزون" subtitle="الكميات المسجّلة في الكتالوج؛ تنقص تلقائياً مع كل طلب وتعود عند الإلغاء أو الإرجاع.">
      {catalog.products.length === 0 ? (
        <EmptyState icon="inventory_2" title="لا منتجات بعد" body="أضف منتجات من صفحة المنتجات وستظهر كمياتها هنا." />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['القطع المتوفرة', formatNumber(stock.pieces)],
              ['قيمة المخزون بسعر البيع', formatIQD(stock.valueAtPrice)],
              ['منتجات نفدت', formatNumber(stock.out)],
              [`منتجات قليلة (${LOW_STOCK} أو أقل)`, formatNumber(stock.low)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl bg-surface-container-lowest p-4 shadow-luxury">
                <span className="block font-label-md text-label-md text-muted-rosewood">{label}</span>
                <span className="mt-1 block font-headline-sm text-headline-sm font-bold tabular-nums text-deep-oxblood">{value}</span>
              </div>
            ))}
          </div>

          <Card>
            <div className="mb-4 flex flex-wrap gap-1 rounded-xl bg-blush-surface p-1" role="group" aria-label="تصفية المخزون">
              {tabs.map(([id, label, n]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  onClick={() => setFilter(id)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 font-label-md text-label-md transition-colors',
                    filter === id ? 'bg-imperial-burgundy text-ivory-canvas shadow' : 'text-warm-ink hover:bg-surface-container-lowest',
                  )}
                >
                  {label} ({formatNumber(n)})
                </button>
              ))}
            </div>
            {rows.length === 0 ? (
              <p className="py-6 text-center font-body-sm text-body-sm text-muted-rosewood">لا منتجات في هذا التصنيف.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-right font-body-sm text-body-sm">
                  <thead className="text-muted-rosewood">
                    <tr>
                      <th className="pb-2 font-label-md font-medium">المنتج</th>
                      <th className="pb-2 font-label-md font-medium">القسم</th>
                      <th className="pb-2 text-left font-label-md font-medium">السعر</th>
                      <th className="pb-2 text-left font-label-md font-medium">الكمية</th>
                      <th className="pb-2 text-left font-label-md font-medium">القيمة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-burgundy">
                    {rows.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2">
                          <Link href={`/admin/products/${p.id}`} className="text-warm-ink underline-offset-4 hover:underline">
                            {p.shortName || p.name}
                          </Link>
                          {p.hidden && (
                            <span className="ms-2 rounded-full bg-blush-surface px-2 py-0.5 font-label-sm text-label-sm text-muted-rosewood">
                              مخفي
                            </span>
                          )}
                        </td>
                        <td className="py-2">{names.get(p.category) ?? p.category}</td>
                        <td className="py-2 text-left tabular-nums">{formatIQD(p.price)}</td>
                        <td
                          className={cn(
                            'py-2 text-left tabular-nums',
                            p.stock <= 0 ? 'font-bold text-semantic-error' : p.stock <= LOW_STOCK ? 'font-bold text-semantic-warning' : '',
                          )}
                        >
                          {formatNumber(Math.max(0, p.stock))}
                        </td>
                        <td className="py-2 text-left tabular-nums">{formatIQD(Math.max(0, p.stock) * p.price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Notice icon="info" className="mt-5">
            القيمة هنا سعر البيع × الكمية، وليست تكلفة الشراء (لا تُسجَّل). لتعديل كمية منتج افتح المنتج من الجدول.
          </Notice>
        </>
      )}
    </AdminPage>
  );
}
