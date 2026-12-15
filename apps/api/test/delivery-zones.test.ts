/** المحافظات، أجور التوصيل حسب المحافظة، وبيانات التواصل العامة في الإعدادات. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GOVERNORATES } from '@iris/shared';
import { starterCatalog } from '@iris/database';
import { orderBody, startStore, type Client, type Store } from './harness.js';

let store: Store;
let owner: Client;
const seed = starterCatalog();
const product = seed.products.find((p) => p.stock > 3 && !p.hidden && !seed.categories.find((c) => c.slug === p.category)?.hidden)!;
const withGov = (phone: string, governorate: string) => {
  const b = orderBody(product.id, phone);
  return { ...b, delivery: { ...b.delivery, governorate } };
};

beforeAll(async () => {
  store = await startStore();
  owner = await store.owner();
});
afterAll(async () => {
  await store?.close();
});

describe('المحافظات وأجور التوصيل', () => {
  it('القائمة تغطي كل محافظات العراق بلا تكرار', () => {
    const names = GOVERNORATES.map((g) => g.value);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBe(19);
    for (const n of ['ديالى', 'الأنبار', 'بابل', 'واسط', 'ذي قار', 'ميسان', 'المثنى', 'القادسية', 'صلاح الدين', 'دهوك', 'حلبجة']) {
      expect(names, n).toContain(n);
    }
  });

  it('الخادم يقبل أي محافظة من القائمة ويرفض غيرها', async () => {
    const ok = await store.client('10.40.0.1').post('/orders', withGov('07701110001', 'دهوك'));
    expect(ok.status).toBeLessThan(300);
    const bad = await store.client('10.40.0.2').post('/orders', withGov('07701110002', 'مدينة وهمية'));
    expect(bad.status).toBe(400);
  });

  it('المالك يحدد أجوراً لمحافظة ويوقف أخرى، والإجمالي يُحسب على الخادم', async () => {
    const settings = (await owner.get('/admin/catalog')).data.catalog.settings;
    const save = await owner.put('/admin/settings/store', {
      ...settings,
      shippingFee: 5000,
      freeShippingThreshold: 0,
      deliveryZones: { البصرة: { fee: 8000 }, حلبجة: { disabled: true }, 'محافظة غير موجودة': { fee: 1 } },
    });
    expect(save.status).toBe(200);
    expect(save.data.catalog.settings.deliveryZones).toEqual({ البصرة: { fee: 8000 }, حلبجة: { disabled: true } });
    const basra = await store.client('10.40.0.3').post('/orders', withGov('07701110003', 'البصرة'));
    expect(basra.data.order.shipping).toBe(8000);
    const baghdad = await store.client('10.40.0.4').post('/orders', withGov('07701110004', 'بغداد'));
    expect(baghdad.data.order.shipping).toBe(5000);
    const stopped = await store.client('10.40.0.5').post('/orders', withGov('07701110005', 'حلبجة'));
    expect(stopped.status).toBe(409);
  });

  it('بيانات التواصل العامة تُحفظ وتُنقّى، وهاتف المدير لا يظهر في الكتالوج العام', async () => {
    await owner.post('/auth/phone', { current: 'Test-Shop-Pass-91', phone: '07705550000' });
    const settings = (await owner.get('/admin/catalog')).data.catalog.settings;
    const save = await owner.put('/admin/settings/store', {
      ...settings,
      phone: '+964 770 123 4567',
      email: 'hello@iris-shop.iq',
      address: 'بغداد – الكرادة',
      whatsapp: '9647701234567',
    });
    expect(save.status).toBe(200);
    const pub = await store.client('10.40.0.6').get('/catalog');
    expect(pub.data.catalog.settings).toMatchObject({ phone: '9647701234567', email: 'hello@iris-shop.iq', address: 'بغداد – الكرادة' });
    expect(JSON.stringify(pub.data)).not.toContain('7705550000');
    expect((await owner.put('/admin/settings/store', { ...settings, email: 'not-an-email' })).status).toBe(400);
  });
});
