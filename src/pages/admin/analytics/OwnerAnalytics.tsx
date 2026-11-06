import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AdminPage, Button, Card, EmptyState, Notice, OfflineNotice } from '@/components/admin/ui';
import { ColumnChart, HBarList } from '@/components/admin/charts';
import { Icon } from '@/components/common/Icon';
import { useCatalog } from '@/data/catalog';
import {
  LOW_STOCK,
  byCategory,
  change,
  couponUsage,
  dailySeries,
  groupBy,
  inPeriod,
  periodOf,
  previousPeriod,
  statusCounts,
  stockSummary,
  summarize,
  topProducts,
} from '@/lib/analytics';
import { cn } from '@/lib/cn';
import { arabicCount, formatIQD, formatNumber, piecesCount, productCount } from '@/lib/format';
import { useAdminOrders } from '@/state/adminOrders';
import { orderStatusLabels, paymentLabels, type OrderStatus, type PaymentMethod } from '@/state/orders';

const RANGES: Array<{ days: number | null; label: string }> = [
  { days: 7, label: 'آخر 7 أيام' },
  { days: 30, label: 'آخر 30 يوماً' },
  { days: 90, label: 'آخر 90 يوماً' },
  { days: null, label: 'كل الفترة' },
];

const pct = (n: number) => `${(n * 100).toFixed(n > 0 && n < 0.1 ? 1 : 0)}%`;

/** شارة التغيّر عن الفترة السابقة بالطول نفسه. */
function Delta({ value }: { value: number | null | undefined }) {
  if (value === undefined) return null;
  if (value === null) return <span className="font-label-sm text-label-sm text-muted-rosewood">لا فترة سابقة للمقارنة</span>;
  const up = value >= 0;
  return (
    <span
      dir="ltr"
      className={cn('inline-flex items-center gap-1 font-label-sm text-label-sm tabular-nums', up ? 'text-semantic-success' : 'text-semantic-error')}
    >
      <Icon name={up ? 'trending_up' : 'trending_down'} className="text-[16px]" />
      {up ? '+' : ''}
      {(value * 100).toFixed(0)}%
    </span>
  );
}

function Kpi({ icon, label, value, hint, delta }: { icon: string; label: string; value: string; hint?: string; delta?: number | null }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-surface-container-lowest p-4 shadow-luxury">
      <div className="flex items-center gap-2 text-muted-rosewood">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blush-surface text-imperial-burgundy">
          <Icon name={icon} className="text-[20px]" />
        </span>
        <span className="font-label-md text-label-md">{label}</span>
      </div>
      <span className="font-headline-sm text-headline-sm font-bold tabular-nums text-deep-oxblood">{value}</span>
      <div className="flex min-h-[18px] items-center gap-2">
        <Delta value={delta} />
        {hint && <span className="font-label-sm text-label-sm text-muted-rosewood">{hint}</span>}
      </div>
    </div>
  );
}

/**
 * لوحة المالك التفصيلية: كل رقم هنا محسوب من طلبات المتجر الفعلية وكتالوجه (lib/analytics.ts).
 * ما لا يُسجَّل في المتجر (التكلفة والربح، المصاريف، الموردون، الزوار) لا يُعرض له رقم، وهو مذكور في البطاقة الأخيرة.
 */
export default function OwnerAnalytics() {
  const catalog = useCatalog();
  const { orders, loading, error, refresh } = useAdminOrders(true);
  const [days, setDays] = useState<number | null>(30);

  const view = useMemo(() => {
    const now = new Date();
    const period = periodOf(days, now);
    const prevP = previousPeriod(period);
    const current = inPeriod(orders, period);
    const prev = prevP ? inPeriod(orders, prevP) : null;
    const sum = summarize(current);
    const prevSum = prev ? summarize(prev) : null;
    const oldest = orders.reduce((m, o) => Math.min(m, Date.parse(o.createdAt)), Date.now());
    const span = Math.ceil((Date.now() - oldest) / 86_400_000) + 1;
    const chartDays = days ?? Math.min(90, Math.max(7, span));
    const series = dailySeries(current, chartDays, now);
    return {
      sum,
      current,
      series,
      chartDays,
      revenueDelta: prevSum ? change(sum.revenue, prevSum.revenue) : undefined,
      ordersDelta: prevSum ? change(sum.orders, prevSum.orders) : undefined,
      status: statusCounts(current),
      top: topProducts(current, 8),
      cats: byCategory(current, catalog.products, catalog.categories),
      gov: groupBy(current, (o) => o.delivery.governorate, 8),
      pay: groupBy(current, (o) => paymentLabels[o.payment as PaymentMethod] ?? o.payment, 5),
      coupons: couponUsage(current),
    };
  }, [orders, days, catalog.products, catalog.categories]);

  const stock = useMemo(() => stockSummary(catalog.products), [catalog.products]);
  const attention = useMemo(
    () => catalog.products.filter((p) => !p.hidden && p.stock <= LOW_STOCK).sort((a, b) => a.stock - b.stock).slice(0, 8),
    [catalog.products],
  );
  const { sum } = view;
  const noOrdersAtAll = orders.length === 0;

  return (
    <AdminPage
      title="لوحة المالك التفصيلية"
      subtitle="أرقام فعلية من طلبات المتجر وكتالوجه، وتتحدث كل دقيقة."
      actions={
        <>
          <div className="flex flex-wrap gap-1 rounded-xl bg-blush-surface p-1" role="group" aria-label="الفترة">
            {RANGES.map((r) => (
              <button
                key={r.label}
                type="button"
                aria-pressed={days === r.days}
                onClick={() => setDays(r.days)}
                className={cn(
                  'rounded-lg px-3 py-1.5 font-label-md text-label-md transition-colors',
                  days === r.days ? 'bg-imperial-burgundy text-ivory-canvas shadow' : 'text-warm-ink hover:bg-surface-container-lowest',
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
          <Button variant="secondary" icon="refresh" busy={loading} onClick={() => void refresh()}>
            تحديث
          </Button>
        </>
      }
    >
      {error && <OfflineNotice message={error} />}

      {noOrdersAtAll && !loading && !error ? (
        <EmptyState
          icon="monitoring"
          title="لا توجد طلبات بعد"
          body="ستظهر هنا المبيعات والرسوم والمنتجات الأكثر طلباً بمجرد وصول أول طلب من المتجر. أرقام المخزون أدناه فعلية من الآن."
        />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi icon="payments" label="إجمالي المبيعات" value={formatIQD(sum.revenue)} delta={view.revenueDelta} hint="شامل التوصيل، بدون الملغاة والمرجعة" />
            <Kpi icon="receipt_long" label="عدد الطلبات" value={formatNumber(sum.orders)} delta={view.ordersDelta} hint={`من أصل ${arabicCount(sum.all, { one: 'طلب واحد', two: 'طلبين', few: 'طلبات', many: 'طلباً' })}`} />
            <Kpi icon="calculate" label="متوسط قيمة الطلب" value={formatIQD(sum.avgOrder)} />
            <Kpi icon="diamond" label="القطع المباعة" value={formatNumber(sum.pieces)} />
            <Kpi icon="pending_actions" label="بانتظار المراجعة" value={formatNumber(sum.pending)} hint="طلبات لم تُؤكَّد بعد" />
            <Kpi icon="local_shipping" label="تم تسليمه" value={formatIQD(sum.deliveredRevenue)} hint={`عدد الطلبات المسلَّمة: ${formatNumber(sum.delivered)}`} />
            <Kpi icon="sell" label="خصومات القسائم" value={formatIQD(sum.discounts)} />
            <Kpi icon="near_me" label="أجور التوصيل المحتسبة" value={formatIQD(sum.shipping)} />
          </div>

          <Card className="mb-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-headline-sm text-headline-sm font-semibold text-deep-oxblood">المبيعات اليومية</h2>
              <span className="font-label-sm text-label-sm text-muted-rosewood">آخر {formatNumber(view.chartDays)} يوماً · د.ع</span>
            </div>
            <ColumnChart
              ariaLabel="المبيعات اليومية بالدينار العراقي"
              points={view.series.map((d) => ({
                label: `${d.date.getDate()}/${d.date.getMonth() + 1}`,
                value: d.revenue,
                title: `${d.key}: ${formatIQD(d.revenue)} · ${formatNumber(d.orders)} طلب`,
              }))}
            />
          </Card>

          <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <h2 className="mb-4 font-headline-sm text-headline-sm font-semibold text-deep-oxblood">حالات الطلبات</h2>
              {sum.all === 0 ? (
                <p className="font-body-sm text-body-sm text-muted-rosewood">لا طلبات في هذه الفترة.</p>
              ) : (
                <>
                  <HBarList
                    rows={(Object.keys(orderStatusLabels) as OrderStatus[])
                      .filter((s) => view.status[s])
                      .map((s) => ({ label: orderStatusLabels[s], value: view.status[s] }))}
                  />
                  <p className="mt-4 font-label-sm text-label-sm text-muted-rosewood">
                    نسبة الإلغاء {pct(sum.cancelRate)} من الطلبات · نسبة الإرجاع {pct(sum.returnRate)} من المسلَّم والمُرجَع
                  </p>
                </>
              )}
            </Card>

            <Card>
              <h2 className="mb-4 font-headline-sm text-headline-sm font-semibold text-deep-oxblood">المبيعات حسب القسم</h2>
              {view.cats.length === 0 ? (
                <p className="font-body-sm text-body-sm text-muted-rosewood">لا مبيعات في هذه الفترة.</p>
              ) : (
                <HBarList tone="gold" rows={view.cats.map((c) => ({ label: c.label, value: c.revenue, display: formatIQD(c.revenue), note: `${formatNumber(c.qty)} قطعة` }))} />
              )}
            </Card>

            <Card>
              <h2 className="mb-4 font-headline-sm text-headline-sm font-semibold text-deep-oxblood">المنتجات الأكثر مبيعاً</h2>
              {view.top.length === 0 ? (
                <p className="font-body-sm text-body-sm text-muted-rosewood">لا مبيعات في هذه الفترة.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right font-body-sm text-body-sm">
                    <thead className="text-muted-rosewood">
                      <tr>
                        <th className="pb-2 font-label-md font-medium">المنتج</th>
                        <th className="pb-2 text-left font-label-md font-medium">القطع</th>
                        <th className="pb-2 text-left font-label-md font-medium">المبلغ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline-burgundy">
                      {view.top.map((r) => (
                        <tr key={r.key}>
                          <td className="max-w-[220px] truncate py-2 text-warm-ink">{r.label}</td>
                          <td className="py-2 text-left tabular-nums">{formatNumber(r.qty)}</td>
                          <td className="py-2 text-left tabular-nums">{formatIQD(r.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card>
              <h2 className="mb-4 font-headline-sm text-headline-sm font-semibold text-deep-oxblood">الطلبات حسب المحافظة</h2>
              {view.gov.length === 0 ? (
                <p className="font-body-sm text-body-sm text-muted-rosewood">لا طلبات في هذه الفترة.</p>
              ) : (
                <HBarList rows={view.gov.map((g) => ({ label: g.label, value: g.orders, note: formatIQD(g.revenue) }))} />
              )}
              {view.pay.length > 0 && (
                <p className="mt-4 font-label-sm text-label-sm text-muted-rosewood">طريقة الدفع: {view.pay.map((p) => `${p.label} (${formatNumber(p.orders)})`).join('، ')}</p>
              )}
            </Card>

            <Card>
              <h2 className="mb-4 font-headline-sm text-headline-sm font-semibold text-deep-oxblood">استخدام القسائم</h2>
              {view.coupons.length === 0 ? (
                <p className="font-body-sm text-body-sm text-muted-rosewood">لم تُستخدم قسائم في هذه الفترة.</p>
              ) : (
                <HBarList tone="gold" rows={view.coupons.map((c) => ({ label: c.code, value: c.orders, note: `خصم ${formatIQD(c.discount)}` }))} />
              )}
            </Card>

            <Card>
              <div className="mb-4 flex items-baseline justify-between gap-2">
                <h2 className="font-headline-sm text-headline-sm font-semibold text-deep-oxblood">المخزون</h2>
                <Link to="/admin/inventory" className="font-label-md text-label-md text-imperial-burgundy underline underline-offset-4">
                  التفاصيل
                </Link>
              </div>
              <p className="mb-3 font-body-sm text-body-sm text-warm-ink">
                {piecesCount(stock.pieces)} في {productCount(stock.visible)} معروضة · نفد {formatNumber(stock.out)} · قليل {formatNumber(stock.low)}
              </p>
              {attention.length === 0 ? (
                <p className="font-body-sm text-body-sm text-muted-rosewood">لا منتجات معروضة نفدت أو قاربت على النفاد.</p>
              ) : (
                <ul className="divide-y divide-hairline-burgundy">
                  {attention.map((p) => (
                    <li key={p.id}>
                      <Link to={`/admin/products/${p.id}`} className="flex items-center justify-between gap-3 py-2">
                        <span className="min-w-0 truncate font-label-md text-label-md text-warm-ink">{p.shortName || p.name}</span>
                        <span className={cn('shrink-0 font-label-md text-label-md tabular-nums', p.stock <= 0 ? 'text-semantic-error' : 'text-semantic-warning')}>
                          {p.stock <= 0 ? 'نفد' : `بقي ${formatNumber(p.stock)}`}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}

      <Notice icon="info">
        هذه اللوحة تعرض ما يسجّله المتجر فقط: الطلبات والكتالوج. <strong>الربح وتكلفة البضاعة والمصاريف والموردون والمشتريات وعدد الزوار</strong> لا تُسجَّل فيه، لذلك لا يظهر لها رقم هنا بدل أرقام
        تقديرية.
      </Notice>
    </AdminPage>
  );
}
