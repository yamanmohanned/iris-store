/** المحافظات كلها، أجور التوصيل الخاصة بمحافظة، وحقول التواصل العامة في إعدادات المتجر. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { starterCatalog } from '@iris/database';
import { GOVERNORATES } from '@iris/shared';
import { orderBody, startStore, type Client, type Store } from './harness.js';

let store: Store;
let owner: Client;
const seed = starterCatalog();
const product = seed.products.find((p) => p.stock > 3 && !p.hidden && p.price < 20000)!;
let n = 0;
const visitor = () => store.client(`10.40.0.${++n}`);
const phone = () => `0771${String(2000000 + n)}`;

beforeAll(async () => {
  store = await startStore();
  owner = await store.owner();
  await store.db.product.update({ where: { id: product.id }, data: { stock: 500 } });
});
afterAll(async () => {
  await store?.close();
});

describe('المحافظات', () => {
  it('القائمة 19 محافظة بلا تكرار وتتضمن الناقصة سابقاً', () => {
    expect(GOVERNORATES).toHaveLength(19);
    expect(new Set(GOVERNORATES.map((g) => g.value)).size).toBe(19);
    for (const name of ['ديالى', 'الأنبار', 'بابل', 'واسط', 'ذي قار', 'ميسان', 'المثنى', 'القادسية', 'صلاح الدين', 'دهوك', 'حلبجة']) {
      expect(GOVERNORATES.map((g) => g.value)).toContain(name);
    }
  });

  it('الطلب يُقبل لكل محافظة ويُرفض لاسم غير معروف', async () => {
    for (const g of GOVERNORATES.slice(0, 19)) {
      const body = orderBody(product.id, phone(), { delivery: { governorate: g.value, district: 'مركز', landmark: 'قرب السوق' } });
      const reply = await visitor().post('/orders', body);
      expect(reply.status, g.value).toBe(200);
      expect(reply.data.order.delivery.governorate).toBe(g.value);
    }
    const bad = await visitor().post(
      '/orders',
      orderBody(product.id, phone(), { delivery: { governorate: 'مدينة غير موجودة', district: 'x', landmark: 'y' } }),
    );
    expect(bad.status).toBe(400);
  });
});

describe('أجور التوصيل حسب المحافظة وحقول التواصل', () => {
  it('الأجر الخاص يُطبَّق على محافظته فقط، والباقي بالأجر العام، والمجاني فوق الحد يبقى مجانياً', async () => {
    const settings = (await owner.get('/admin/catalog')).data.catalog.settings;
    const save = await owner.put('/admin/settings/store', {
      ...settings,
      shippingFee: 5000,
      freeShippingThreshold: product.price * 2 + 1,
      governorateFees: { البصرة: 8000, دهوك: 12000 },
      phone: '0770 123 4567',
      email: 'hello@example.com',
      address: 'بغداد، الكرادة',
    });
    expect(save.status).toBe(200);
    const place = (governorate: string, qty = 1) =>
      visitor().post(
        '/orders',
        orderBody(product.id, phone(), {
          delivery: { governorate, district: 'مركز', landmark: 'قرب السوق' },
          lines: [{ productId: product.id, qty }],
        }),
      );
    expect((await place('البصرة')).data.order.shipping).toBe(8000);
    expect((await place('دهوك')).data.order.shipping).toBe(12000);
    expect((await place('بغداد')).data.order.shipping).toBe(5000);
    expect((await place('البصرة', 3)).data.order.shipping).toBe(0);
  });

  it('الإعدادات العامة تحمل الهاتف والبريد والعنوان والأجور، وتُرفض محافظة مجهولة وبريد غير صالح', async () => {
    const pub = (await visitor().get('/catalog')).data.catalog.settings;
    expect(pub).toMatchObject({
      phone: '0770 123 4567',
      email: 'hello@example.com',
      address: 'بغداد، الكرادة',
      governorateFees: { البصرة: 8000, دهوك: 12000 },
    });
    const settings = (await owner.get('/admin/catalog')).data.catalog.settings;
    expect((await owner.put('/admin/settings/store', { ...settings, governorateFees: { مجهولة: 1 } })).status).toBe(400);
    expect((await owner.put('/admin/settings/store', { ...settings, email: 'not-an-email' })).status).toBe(400);
    expect((await owner.put('/admin/settings/store', { ...settings, governorateFees: { البصرة: '' } })).status).toBe(200);
  });
});
