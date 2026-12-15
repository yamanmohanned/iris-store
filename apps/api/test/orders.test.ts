/** دورة الطلب: الأسعار والمخزون والتزامن والإلغاء والتتبع والحدود وإشعار البريد، ثم لوحة المالك مقابل قاعدة البيانات. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { starterCatalog } from '@iris/database';
import { createServer, type AddressInfo, type Server } from 'node:net';
import { orderBody, staffInput, startStore, type Client, type Json, type Store } from './harness.js';

let store: Store;
let owner: Client;
let smtp: Server;
const mails: string[] = [];
const seed = starterCatalog();
const visible = seed.products.filter((p) => !p.hidden && !seed.categories.find((c) => c.slug === p.category)?.hidden);
const [a, b] = visible;

/** خادم SMTP صغير للاختبار: يقبل الرسالة ويحفظها، ولا يرسل شيئاً إلى الخارج. */
function fakeSmtp(): Promise<Server> {
  const server = createServer((socket) => {
    let data = false;
    let message = '';
    socket.write('220 test\r\n');
    socket.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      if (data) {
        message += text;
        if (message.endsWith('\r\n.\r\n')) {
          mails.push(message);
          data = false;
          socket.write('250 stored\r\n');
        }
        return;
      }
      if (/^DATA/i.test(text)) {
        data = true;
        message = '';
        socket.write('354 go\r\n');
      } else if (/^QUIT/i.test(text)) socket.end('221 bye\r\n');
      else socket.write('250 ok\r\n');
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const stockOf = async (id: string) => (await store.db.product.findUniqueOrThrow({ where: { id } })).stock;
const setStock = (id: string, stock: number) => store.db.product.update({ where: { id }, data: { stock } });
let ipSeq = 0;
const visitor = () => store.client(`10.20.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`);
let phoneSeq = 0;
const phone = () => `0770${String(1000000 + ++phoneSeq)}`;

beforeAll(async () => {
  smtp = await fakeSmtp();
  store = await startStore({
    env: {
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String((smtp.address() as AddressInfo).port),
      SMTP_SECURE: 'false',
      NOTIFY_EMAIL: 'owner@example.test',
    },
  });
  owner = await store.owner();
  const settings = (await owner.get('/admin/catalog')).data.catalog.settings;
  await owner.put('/admin/settings/store', {
    ...settings,
    shippingFee: 5000,
    freeShippingThreshold: 50000,
    coupons: { SAVE10: { percent: 10, label: 'خصم' } },
  });
  for (const p of [a, b]) await setStock(p.id, 200);
});
afterAll(async () => {
  await store?.close();
  smtp?.close();
});

describe('إنشاء الطلب', () => {
  let order: Json;

  it('الأسعار من قاعدة البيانات لا من المتصفح، والكمية تُحجز، والطلب يُحفظ', async () => {
    const before = await stockOf(a.id);
    const body = orderBody(a.id, phone(), { lines: [{ productId: a.id, qty: 2, price: 1 }], total: 1 });
    const reply = await visitor().post('/orders', body);
    expect(reply.status).toBe(200);
    order = reply.data.order;
    const price = (await store.db.product.findUniqueOrThrow({ where: { id: a.id } })).price;
    const subtotal = price * 2;
    const shipping = subtotal >= 50000 ? 0 : 5000;
    expect(order).toMatchObject({
      id: 1055,
      status: 'pending',
      subtotal,
      shipping,
      discount: 0,
      total: subtotal + shipping,
      payment: 'cod',
    });
    expect(await stockOf(a.id)).toBe(before - 2);
    const saved = await store.db.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true, customer: true } });
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0]).toMatchObject({ productId: a.id, qty: 2, price });
    expect(saved.customer.phone).toBe(order.customer.phone);
  });

  it('يرسل إشعار البريد للمالك بتفاصيل الطلب', async () => {
    await vi.waitFor(() => expect(mails.length).toBeGreaterThan(0), { timeout: 15_000 });
    const mail = mails[0];
    expect(mail).toContain('To: owner@example.test');
    const encoded = mail
      .split('\r\n\r\n')
      .slice(1)
      .join('\r\n\r\n')
      .replace(/\r\n\.\r\n$/, '');
    const text = /Content-Transfer-Encoding: base64/i.test(mail)
      ? Buffer.from(encoded, 'base64').toString('utf8')
      : Buffer.from(
          encoded.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))),
          'latin1',
        ).toString('utf8');
    expect(text).toContain(String(order.id));
    expect(text).toContain(order.customer.phone);
  });

  it('أرقام الطلبات متسلسلة', async () => {
    const next = await visitor().post('/orders', orderBody(a.id, phone()));
    expect(next.data.order.id).toBe(order.id + 1);
  });

  it('القسيمة تُطبَّق من الخادم، وغير الصالحة ترفض الطلب', async () => {
    const ok = await visitor().post('/orders', orderBody(a.id, phone(), { couponCode: 'save10' }));
    expect(ok.data.order).toMatchObject({ couponCode: 'SAVE10', discount: Math.round(ok.data.order.subtotal * 0.1) });
    expect((await visitor().post('/orders', orderBody(a.id, phone(), { couponCode: 'NOPE' }))).status).toBe(409);
  });

  it.each([
    ['طريقة دفع مجهولة', { payment: 'bitcoin' }],
    ['الدفع بالبطاقة غير المفعّل', { payment: 'card' }],
    ['ملاحظة أطول من 500 حرف', { delivery: { governorate: 'بغداد', district: 'x', landmark: 'y', notes: 'x'.repeat(600) } }],
    ['أكثر من 50 قطعة', { lines: Array.from({ length: 6 }, () => ({ productId: a.id, qty: 10 })) }],
    ['سلة فارغة', { lines: [] }],
    ['هاتف غير صحيح', { customer: { name: 'زبونة', phone: '123' } }],
  ])('يرفض: %s', async (_label, extra) => {
    expect((await visitor().post('/orders', orderBody(a.id, phone(), extra))).status).toBe(400);
  });

  it('الحقول المجهولة لا تُخزَّن', async () => {
    const reply = await visitor().post(
      '/orders',
      orderBody(a.id, phone(), { delivery: { governorate: 'بغداد', district: 'x', landmark: 'y', evil: { deep: 'x'.repeat(1000) } } }),
    );
    expect(reply.status).toBe(200);
    expect(reply.data.order.delivery).not.toHaveProperty('evil');
  });

  it('منتج غير موجود أو مخفي ← 409 دون أي حجز', async () => {
    expect((await visitor().post('/orders', orderBody('nope', phone()))).status).toBe(409);
    await owner.patch(`/admin/products/${b.id}`, { hidden: true });
    const before = await stockOf(a.id);
    const mixed = orderBody(a.id, phone(), {
      lines: [
        { productId: a.id, qty: 1 },
        { productId: b.id, qty: 1 },
      ],
    });
    expect((await visitor().post('/orders', mixed)).status).toBe(409);
    expect(await stockOf(a.id)).toBe(before);
    await owner.patch(`/admin/products/${b.id}`, { hidden: false });
  });

  it('قطعة ظاهرة بلا سعر (صف قديم) لا تُباع ← 409 دون حجز', async () => {
    const original = (await store.db.product.findUniqueOrThrow({ where: { id: b.id } })).price;
    await store.db.product.update({ where: { id: b.id }, data: { price: 0 } });
    const before = await stockOf(b.id);
    const reply = await visitor().post('/orders', orderBody(b.id, phone()));
    await store.db.product.update({ where: { id: b.id }, data: { price: original } });
    expect(reply.status).toBe(409);
    expect(await stockOf(b.id)).toBe(before);
  });

  it('الأجسام الكبيرة في المسارات العامة ← 413', async () => {
    const huge = orderBody(a.id, phone(), { customer: { name: 'x'.repeat(70_000), phone: '07801112298' } });
    expect((await visitor().post('/orders', huge)).status).toBe(413);
    expect((await visitor().post('/auth/login', { username: 'x'.repeat(70_000), password: 'y' })).status).toBe(413);
    expect((await visitor().post('/orders/track', { id: 1, phone: '0'.repeat(70_000) })).status).toBe(413);
    expect((await visitor().post('/orders', '{not json')).status).toBe(400);
  });
});

describe('المخزون تحت التزامن وإعادة الإرسال', () => {
  it('طلبان متزامنان على آخر قطعة: واحد فقط ينجح', async () => {
    await setStock(b.id, 1);
    const replies = await Promise.all([
      visitor().post('/orders', orderBody(b.id, phone())),
      visitor().post('/orders', orderBody(b.id, phone())),
    ]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stockOf(b.id)).toBe(0);
  });

  it('إعادة الإرسال بالمفتاح نفسه (حتى متوازية) لا تكرر الطلب ولا الحجز', async () => {
    await setStock(b.id, 20);
    const number = phone();
    const headers = { 'Idempotency-Key': 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' };
    const client = visitor();
    const replies = await Promise.all([1, 2, 3].map(() => client.post('/orders', orderBody(b.id, number), { headers })));
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(new Set(replies.map((r) => r.data.order.id)).size).toBe(1);
    expect(await stockOf(b.id)).toBe(19);
    const stolen = await visitor().post('/orders', orderBody(b.id, phone()), { headers });
    expect(stolen.status).toBe(409);
  });
});

describe('حالة الطلب والمخزون', () => {
  let id: number;
  const setStatus = (status: string) => owner.patch(`/admin/orders/${id}/status`, { status });

  beforeAll(async () => {
    await setStock(b.id, 10);
    id = (await visitor().post('/orders', orderBody(b.id, phone(), { lines: [{ productId: b.id, qty: 3 }] }))).data.order.id;
  });

  it('التقدم في المراحل لا يغيّر المخزون', async () => {
    for (const status of ['confirmed', 'preparing', 'shipped', 'delivered'])
      expect((await setStatus(status)).data.order.status).toBe(status);
    expect(await stockOf(b.id)).toBe(7);
  });

  it('الإرجاع أو الإلغاء يعيد الكمية مرة واحدة فقط', async () => {
    await setStatus('returned');
    expect(await stockOf(b.id)).toBe(10);
    await setStatus('returned');
    await setStatus('cancelled');
    await setStatus('cancelled');
    expect(await stockOf(b.id)).toBe(10);
  });

  it('إلغاءان متزامنان لا يعيدان الكمية مرتين', async () => {
    await setStatus('pending');
    expect(await stockOf(b.id)).toBe(7);
    await Promise.all([setStatus('cancelled'), setStatus('cancelled'), setStatus('cancelled')]);
    expect(await stockOf(b.id)).toBe(10);
  });

  it('التراجع عن الإلغاء يحجز من جديد، ولا ينزل المخزون تحت الصفر', async () => {
    await setStock(b.id, 1);
    expect((await setStatus('confirmed')).status).toBe(200);
    expect(await stockOf(b.id)).toBe(0);
  });

  it('حالة أو رقم غير معروفين', async () => {
    expect((await setStatus('lost')).status).toBe(400);
    expect((await owner.patch('/admin/orders/999999/status', { status: 'confirmed' })).status).toBe(404);
    expect((await owner.get('/admin/orders/999999')).status).toBe(404);
    expect((await owner.get(`/admin/orders/${id}`)).data.order.id).toBe(id);
  });
});

describe('تتبع الزبون', () => {
  const number = '07801112233';
  let id: number;
  beforeAll(async () => {
    id = (await visitor().post('/orders', orderBody(a.id, number))).data.order.id;
  });

  it('يعيد الحالة والقطع والمبالغ بلا اسم الزبون ولا عنوانه', async () => {
    const reply = await visitor().post('/orders/track', { id, phone: number });
    expect(reply.status).toBe(200);
    expect(reply.data.order).toMatchObject({ id, status: 'pending' });
    expect(reply.data.order.lines).toBeInstanceOf(Array);
    expect(reply.data.order).not.toHaveProperty('customer');
    expect(reply.data.order).not.toHaveProperty('delivery');
  });

  it('لا تتبع عبر GET ولا برقم هاتف آخر', async () => {
    expect((await visitor().get(`/orders/track?id=${id}&phone=${number}`)).status).toBe(404);
    expect((await visitor().post('/orders/track', { id, phone: '07801112234' })).status).toBe(404);
  });

  it('المحاولة 21 لهاتف واحد خلال ساعة ← 429 مهما تغيّر الجهاز', async () => {
    const probe = '07801119876';
    let limitedAt = 0;
    for (let i = 0; i < 21 && !limitedAt; i++) {
      if ((await visitor().post('/orders/track', { id: 5000 + i, phone: probe })).status === 429) limitedAt = i + 1;
    }
    expect(limitedAt).toBe(21);
    expect((await visitor().post('/orders/track', { id: 5000, phone: '07801119877' })).status).toBe(404);
  });
});

describe('حدود الطلبات', () => {
  it('ثلاثة طلبات معلقة لنفس الهاتف، والرابع ← 429', async () => {
    await setStock(a.id, 100);
    const number = '07809990000';
    for (let i = 0; i < 3; i++) expect((await visitor().post('/orders', orderBody(a.id, number))).status).toBe(200);
    expect((await visitor().post('/orders', orderBody(a.id, number))).status).toBe(429);
  });

  it('12 طلباً من الجهاز نفسه في الساعة', async () => {
    const client = store.client('10.99.0.1');
    const statuses: number[] = [];
    for (let i = 0; i < 13; i++) statuses.push((await client.post('/orders', orderBody(a.id, phone()))).status);
    expect(statuses.slice(0, 12)).toEqual(Array(12).fill(200));
    expect(statuses[12]).toBe(429);
  });
});

describe('لوحة المالك تطابق سجلات قاعدة البيانات', () => {
  it('الإيراد وعدد الطلبات المحتسبة وحالاتها', async () => {
    const overview = (await owner.get('/admin/analytics/overview?days=7')).data.overview;
    const rows = await store.db.$queryRaw<Array<{ all: number; counted: number; revenue: number; cancelled: number }>>`
      SELECT count(*)::int AS "all",
             count(*) FILTER (WHERE status NOT IN ('cancelled','returned'))::int AS counted,
             coalesce(sum(total) FILTER (WHERE status NOT IN ('cancelled','returned')), 0)::int AS revenue,
             count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled
      FROM orders`;
    expect(overview.summary).toMatchObject({
      all: rows[0].all,
      orders: rows[0].counted,
      revenue: rows[0].revenue,
      cancelled: rows[0].cancelled,
    });
    const pieces = await store.db.$queryRaw<Array<{ n: number }>>`
      SELECT coalesce(sum(i.qty), 0)::int AS n FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.status NOT IN ('cancelled','returned')`;
    expect(overview.summary.pieces).toBe(pieces[0].n);
    expect(overview.series).toHaveLength(7);
    expect(overview.series.reduce((n: number, d: Json) => n + d.revenue, 0)).toBe(rows[0].revenue);
    expect(overview.coupons[0]).toMatchObject({ code: 'SAVE10' });
  });

  it('الزبائن مجمّعون بالهاتف، والمخزون من المنتجات', async () => {
    const customers = (await owner.get('/admin/customers')).data.customers;
    expect(customers).toHaveLength(await store.db.customer.count());
    const inventory = (await owner.get('/admin/inventory')).data;
    const stock = await store.db.product.aggregate({ _sum: { stock: true }, _count: true });
    expect(inventory.summary).toMatchObject({ products: stock._count, pieces: stock._sum.stock });
  });

  it('فترة غير صالحة ← 400، و«الكل» مقبولة، وللمالك وحده', async () => {
    expect((await owner.get('/admin/analytics/overview?days=5')).status).toBe(400);
    expect((await owner.get('/admin/analytics/overview?days=all')).status).toBe(200);
    await owner.post(
      '/admin/staff',
      staffInput('viewer', 'look-only-pass-1', { orders: 'view', products: 'view', categories: 'view', settings: 'view' }),
    );
    const viewer = store.client('10.30.0.1');
    await viewer.login('viewer', 'look-only-pass-1');
    expect((await viewer.get('/admin/analytics/overview')).status).toBe(403);
  });
});
