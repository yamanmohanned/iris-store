'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { AdminPage, Button, Card, EmptyState, Notice, OfflineNotice, inputClass } from '@/components/admin/ui';
import type { CustomerRow } from '@iris/shared';
import { formatDate, formatIQD, formatNumber } from '@iris/shared';
import { analyticsApi } from '@/lib/adminApi';
import { ADMIN_KEYS } from '@/state/adminKeys';

const NONE: CustomerRow[] = [];

/**
 * الزبائن من الطلبات الفعلية، مجمّعين برقم الهاتف (لا توجد حسابات زبائن على الخادم).
 * لا يوجد هنا تقييم ولا مستوى ولاء ولا بيانات لم يكتبها الزبون في طلبه.
 */
export default function CustomersInsights() {
  const query = useQuery({ queryKey: ADMIN_KEYS.customers, queryFn: async () => (await analyticsApi.customers()).customers });
  const loading = query.isFetching;
  const error = query.error?.message;
  const refresh = () => query.refetch();
  const [q, setQ] = useState('');

  const all = query.data ?? NONE;
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? all.filter((c) => c.name.toLowerCase().includes(needle) || c.phone.includes(needle)) : all;
  }, [all, q]);

  const repeat = all.filter((c) => c.orders >= 2).length;
  const buyers = all.filter((c) => c.orders >= 1);
  const totalSpent = buyers.reduce((n, c) => n + c.spent, 0);

  return (
    <AdminPage
      title="الزبائن"
      subtitle="مجمّعون برقم الهاتف من طلبات المتجر الفعلية."
      actions={
        <Button variant="secondary" icon="refresh" busy={loading} onClick={() => void refresh()}>
          تحديث
        </Button>
      }
    >
      {error && <OfflineNotice message={error} />}
      {all.length === 0 && !loading ? (
        <EmptyState icon="groups" title="لا زبائن بعد" body="يظهر الزبون هنا بعد أول طلب منه." />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['إجمالي الزبائن', formatNumber(all.length)],
              ['اشتروا فعلاً', formatNumber(buyers.length)],
              ['عادوا بطلب ثانٍ أو أكثر', formatNumber(repeat)],
              ['متوسط إنفاق الزبون', formatIQD(buyers.length ? totalSpent / buyers.length : 0)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl bg-surface-container-lowest p-4 shadow-luxury">
                <span className="block font-label-md text-label-md text-muted-rosewood">{label}</span>
                <span className="mt-1 block font-headline-sm text-headline-sm font-bold tabular-nums text-deep-oxblood">{value}</span>
              </div>
            ))}
          </div>

          <Card>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ابحث بالاسم أو رقم الهاتف"
              aria-label="بحث في الزبائن"
              className={`${inputClass} mb-4 max-w-md`}
            />
            {rows.length === 0 ? (
              <p className="py-6 text-center font-body-sm text-body-sm text-muted-rosewood">لا نتائج.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-right font-body-sm text-body-sm">
                  <thead className="text-muted-rosewood">
                    <tr>
                      <th className="pb-2 font-label-md font-medium">الزبون</th>
                      <th className="pb-2 font-label-md font-medium">الهاتف</th>
                      <th className="pb-2 font-label-md font-medium">المحافظة</th>
                      <th className="pb-2 text-left font-label-md font-medium">الطلبات</th>
                      <th className="pb-2 text-left font-label-md font-medium">القطع</th>
                      <th className="pb-2 text-left font-label-md font-medium">الإنفاق</th>
                      <th className="pb-2 font-label-md font-medium">آخر طلب</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-burgundy">
                    {rows.map((c) => (
                      <tr key={c.phone}>
                        <td className="py-2 text-warm-ink">{c.name}</td>
                        <td className="py-2 tabular-nums" dir="ltr">
                          {c.phone}
                        </td>
                        <td className="py-2">{c.governorate}</td>
                        <td className="py-2 text-left tabular-nums">
                          {formatNumber(c.orders)}
                          {c.cancelled > 0 && <span className="ms-1 text-muted-rosewood">(+{formatNumber(c.cancelled)} ملغى)</span>}
                        </td>
                        <td className="py-2 text-left tabular-nums">{formatNumber(c.pieces)}</td>
                        <td className="py-2 text-left tabular-nums">{formatIQD(c.spent)}</td>
                        <td className="py-2">{formatDate(c.lastAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Notice icon="info" className="mt-5">
            الإنفاق يشمل الطلبات غير الملغاة وغير المرجعة فقط، شاملاً التوصيل. أرقام الهواتف خاصة بالمالك فلا تُشارَك.
          </Notice>
        </>
      )}
    </AdminPage>
  );
}
