import { describe, expect, it } from 'vitest';
import * as a from '../src/analytics.js';

describe('تقارير المالك', () => {
  it('تحليلات المالك تُحسب من الطلبات الفعلية فقط ولا تُحتسب الملغاة والمرجعة', () => {
    const now = new Date('2026-11-06T15:00:00+03:00'); // 6 تشرين الثاني 2026 بتوقيت بغداد
    const at = (daysAgo: number, h = 10) => new Date(Date.parse(`2026-11-06T${h}:00:00+03:00`) - daysAgo * 86_400_000).toISOString();
    const order = (
      id: number,
      daysAgo: number,
      status: string,
      lines: Array<{ id: string; qty: number; price: number }>,
      extra: { discount?: number; shipping?: number; name?: string; phone?: string; gov?: string; code?: string } = {},
    ) => {
      const subtotal = lines.reduce((n, l) => n + l.price * l.qty, 0);
      const discount = extra.discount ?? 0;
      const shipping = extra.shipping ?? 5000;
      return {
        id,
        createdAt: at(daysAgo),
        status,
        customer: { name: extra.name ?? 'س', phone: extra.phone ?? '0770' + id },
        delivery: { governorate: extra.gov ?? 'بغداد' },
        payment: 'cod',
        lines: lines.map((l) => ({ productId: l.id, name: l.id, qty: l.qty, price: l.price })),
        subtotal,
        discount,
        shipping,
        total: subtotal - discount + shipping,
        couponCode: extra.code,
      };
    };
    const orders = [
      order(1, 0, 'delivered', [{ id: 'a', qty: 2, price: 8000 }]), // 16000 + 5000 = 21000
      order(
        2,
        1,
        'pending',
        [
          { id: 'a', qty: 1, price: 8000 },
          { id: 'b', qty: 1, price: 6000 },
        ],
        { discount: 1400, code: 'X10' },
      ), // 14000-1400+5000 = 17600
      order(3, 2, 'cancelled', [{ id: 'b', qty: 3, price: 6000 }]),
      order(4, 40, 'delivered', [{ id: 'b', qty: 1, price: 6000 }], { phone: '07700001' }), // خارج آخر 30 يوماً
      order(5, 3, 'returned', [{ id: 'a', qty: 1, price: 8000 }], { gov: 'البصرة' }),
    ];
    const all = a.summarize(orders);
    expect.soft(all.all).toEqual(5);
    expect.soft(all.orders).toEqual(3); // الملغى والمرجع خارج المبيعات
    expect.soft(all.revenue).toEqual(21000 + 17600 + 11000);
    expect.soft(all.discounts).toEqual(1400);
    expect.soft(all.pieces).toEqual(2 + 2 + 1);
    expect.soft(all.cancelled).toEqual(1);
    expect.soft(all.returned).toEqual(1);
    expect.soft(all.deliveredRevenue).toEqual(21000 + 11000);
    expect(all.returnRate).toBeCloseTo(1 / 3); // 1 مرجع من 3 (2 مسلّمة + 1 مرجعة)
    expect.soft(a.summarize([]).avgOrder).toEqual(0);

    const p30 = a.periodOf(30, now);
    const in30 = a.inPeriod(orders, p30);
    expect.soft(in30.length).toEqual(4);
    const prev = a.inPeriod(orders, a.previousPeriod(p30)!);
    expect.soft(prev.map((o) => o.id)).toEqual([4]);
    expect.soft(a.previousPeriod(a.periodOf(null, now))).toEqual(null);
    expect.soft(a.change(10, 0)).toEqual(null);
    expect.soft(a.change(15, 10)).toEqual(0.5);

    const series = a.dailySeries(orders, 7, now);
    expect.soft(series.length).toEqual(7);
    expect.soft(series.at(-1)!.revenue).toEqual(21000); // اليوم
    expect.soft(series.at(-2)!.orders).toEqual(1); // أمس
    expect.soft(series.reduce((n, d) => n + d.revenue, 0)).toEqual(21000 + 17600); // الملغى والمرجع خارج الرسم

    const top = a.topProducts(orders);
    expect.soft(top.map((r) => [r.key, r.qty])).toEqual([
      ['a', 3],
      ['b', 2],
    ]);
    const cats = a.byCategory(
      orders,
      [{ id: 'a', category: 'c1', name: 'a', shortName: 'a', price: 1, stock: 1 }],
      [{ slug: 'c1', name: 'القلائد' }],
    );
    expect.soft(cats.map((r) => r.label).sort()).toEqual(['القلائد', 'منتجات محذوفة'].sort());
    expect.soft(a.couponUsage(orders)).toEqual([{ code: 'X10', orders: 1, discount: 1400 }]);
    expect.soft(a.groupBy(orders, (o) => o.delivery.governorate)[0].label).toEqual('بغداد');

    const cust = a.customersFrom(orders);
    expect.soft(cust.length).toEqual(5);
    expect.soft(cust[0].spent).toEqual(21000);

    const st = a.stockSummary([
      { id: 'a', name: 'a', shortName: 'a', category: 'c', price: 1000, stock: 0 },
      { id: 'b', name: 'b', shortName: 'b', category: 'c', price: 2000, stock: 2, hidden: true },
      { id: 'c', name: 'c', shortName: 'c', category: 'c', price: 500, stock: 10 },
    ]);
    expect.soft([st.out, st.low, st.hidden, st.visible, st.pieces, st.valueAtPrice]).toEqual([1, 1, 1, 2, 12, 9000]);
  });

  it('حدود اليوم بتوقيت بغداد لا بتوقيت الخادم', () => {
    // 22:30 UTC هو 01:30 من اليوم التالي في بغداد
    expect(a.dayKey(new Date('2026-11-05T22:30:00Z'))).toBe('2026-11-06');
    const period = a.periodOf(1, new Date('2026-11-06T00:10:00+03:00'));
    expect(period.from).toBe(Date.parse('2026-11-06T00:00:00+03:00'));
    expect(period.to).toBe(Date.parse('2026-11-07T00:00:00+03:00'));
  });
});
