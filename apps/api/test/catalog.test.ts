/** الكتالوج العام، تعديلات الأقسام والمنتجات والإعدادات، تنظيف المدخلات، والقسائم. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { starterCatalog } from '@iris/database';
import { staffInput, startStore, type Client, type Json, type Store } from './harness.js';

let store: Store;
let owner: Client;
let prod: Client;
let cats: Client;
const seed = starterCatalog();
const first = seed.products[0];

const full = async (): Promise<Json> => (await owner.get('/admin/catalog')).data.catalog;
const productOf = (catalog: Json, id: string) => catalog.products.find((p: Json) => p.id === id);

beforeAll(async () => {
  store = await startStore();
  owner = await store.owner();
  await owner.post('/admin/staff', staffInput('prod1', 'prod-pass-1', { products: 'edit' }));
  await owner.post('/admin/staff', staffInput('cats1', 'cats-pass-1', { categories: 'edit' }));
  prod = store.client('10.1.0.1');
  cats = store.client('10.1.0.2');
  await prod.login('prod1', 'prod-pass-1');
  await cats.login('cats1', 'cats-pass-1');
});
afterAll(async () => {
  await store?.close();
});

describe('الكتالوج العام', () => {
  it('يطابق المحتوى الافتتاحي المخزن في PostgreSQL', async () => {
    const reply = await store.client().get('/catalog');
    expect(reply.status).toBe(200);
    expect(reply.data.catalog.products).toHaveLength(seed.products.filter((p) => !p.hidden).length);
    expect(productOf(reply.data.catalog, first.id)).toMatchObject({ name: first.name, price: first.price, category: first.category });
  });

  it('لا يعرض المسودات المخفية ولا رموز القسائم', async () => {
    await owner.put('/admin/settings/store', { ...(await full()).settings, coupons: { SPRING10: { percent: 10, label: 'ربيع' } } });
    await owner.patch(`/admin/products/${first.id}`, { hidden: true });
    const pub = (await store.client().get('/catalog')).data.catalog;
    expect(productOf(pub, first.id)).toBeUndefined();
    expect(pub.settings.coupons).toEqual({});
    expect(JSON.stringify(pub)).not.toContain('SPRING10');
    expect(productOf(await full(), first.id).hidden).toBe(true);
    await owner.patch(`/admin/products/${first.id}`, { hidden: false });
  });

  it('فحص القسيمة: صالحة وغير صالحة، مع حد للمحاولات', async () => {
    const client = store.client('10.2.0.1');
    expect((await client.post('/coupons/check', { code: 'spring10' })).data.coupon).toMatchObject({ code: 'SPRING10', percent: 10 });
    expect((await client.post('/coupons/check', { code: 'NOPE' })).data.coupon).toBeNull();
    let limited = 0;
    for (let i = 0; i < 30; i++) if ((await client.post('/coupons/check', { code: `GUESS${i}` })).status === 429) limited++;
    expect(limited).toBeGreaterThan(0);
  });
});

describe('قاعدة الدمج: كل حساب يغيّر ما يملك تعديله فقط', () => {
  it('مدخل المنتجات يعدّل المنتجات، لا الإعدادات ولا الأقسام', async () => {
    const before = await full();
    expect((await prod.patch(`/admin/products/${first.id}`, { price: 4321 })).status).toBe(200);
    expect((await prod.put('/admin/settings/store', { ...before.settings, shippingFee: 1 })).status).toBe(403);
    expect((await prod.patch(`/admin/categories/${first.category}`, { name: 'اسم مخترق' })).status).toBe(403);
    const after = await full();
    expect(productOf(after, first.id).price).toBe(4321);
    expect(after.settings.shippingFee).toBe(before.settings.shippingFee);
    expect(after.categories).toEqual(before.categories);
  });

  it('التعديل الجزئي لا يمس الحقول غير المرسلة (خصوصاً الكمية)', async () => {
    await store.db.product.update({ where: { id: first.id }, data: { stock: 7 } });
    await prod.patch(`/admin/products/${first.id}`, { price: 4500 });
    expect(productOf(await full(), first.id)).toMatchObject({ stock: 7, price: 4500, name: first.name });
  });

  it('منظم الأقسام يعدّل الأقسام فقط، ولا يحذف قسماً فيه منتجات', async () => {
    const reply = await cats.patch(`/admin/categories/${first.category}`, { description: 'وصف جديد من منظم الأقسام' });
    expect(reply.status).toBe(200);
    expect(reply.data.catalog.categories.find((c: Json) => c.slug === first.category).description).toBe('وصف جديد من منظم الأقسام');
    expect((await cats.patch(`/admin/products/${first.id}`, { price: 1 })).status).toBe(403);
    expect((await cats.delete(`/admin/categories/${first.category}`)).status).toBe(403);
  });
});

describe('الأقسام', () => {
  it('إنشاء، تكرار مرفوض، ترتيب، إخفاء', async () => {
    const made = await owner.post('/admin/categories', {
      slug: 'new-line',
      name: 'تشكيلة جديدة',
      title: 'تشكيلة',
      description: 'وصف',
      image: '',
    });
    expect(made.status).toBe(200);
    expect(
      (await owner.post('/admin/categories', { slug: 'new-line', name: 'مكرر', title: 'م', description: 'م', image: '' })).status,
    ).toBe(409);
    const slugs = made.data.catalog.categories.map((c: Json) => c.slug);
    const reversed = [...slugs].reverse();
    const ordered = await owner.put('/admin/categories/order', { ids: reversed });
    expect(ordered.data.catalog.categories.map((c: Json) => c.slug)).toEqual(reversed);
    expect((await owner.put('/admin/categories/order', { ids: slugs.slice(1) })).status).toBe(409);
    await owner.put('/admin/categories/order', { ids: slugs });
    const hidden = await owner.patch('/admin/categories/new-line', { hidden: true });
    expect(hidden.data.catalog.categories.find((c: Json) => c.slug === 'new-line').hidden).toBe(true);
    const pub = (await store.client().get('/catalog')).data.catalog;
    expect(pub.categories.map((c: Json) => c.slug)).not.toContain('new-line');
  });

  it('حذف قسم فيه منتجات يتطلب نقلها أولاً', async () => {
    expect((await owner.delete(`/admin/categories/${first.category}`)).status).toBe(409);
    expect((await owner.delete(`/admin/categories/${first.category}?moveTo=missing`)).status).toBe(404);
    const moved = await owner.delete(`/admin/categories/${first.category}?moveTo=new-line`);
    expect(moved.status).toBe(200);
    expect(productOf(moved.data.catalog, first.id).category).toBe('new-line');
    expect(moved.data.catalog.categories.map((c: Json) => c.slug)).not.toContain(first.category);
  });
});

describe('المنتجات وتنظيف المدخلات', () => {
  const draft = { name: 'قطعة اختبار', shortName: 'قطعة', category: 'new-line', summary: 'وصف', metal: 'فضة', price: 9000, stock: 3 };

  it('إنشاء منتج ثم ترتيبه ثم حذفه', async () => {
    const made = await owner.post('/admin/products', { ...draft, id: 'p-test-1', slug: 'test-piece', sku: 'T-1', image: '/images/x.jpg' });
    expect(made.status).toBe(200);
    expect(productOf(made.data.catalog, 'p-test-1')).toMatchObject({ price: 9000, stock: 3 });
    expect(
      (await owner.post('/admin/products', { ...draft, id: 'p-test-1', slug: 'other', sku: 'T-2', image: '/images/x.jpg' })).status,
    ).toBe(409);
    const all = made.data.catalog.products.map((p: Json) => p.id);
    const swapped = await owner.put('/admin/products/order', { ids: ['p-test-1', all[0]] });
    expect(swapped.data.catalog.products[0].id).toBe('p-test-1');
    expect((await owner.delete('/admin/products/p-test-1')).status).toBe(200);
    expect((await owner.delete('/admin/products/p-test-1')).status).toBe(404);
  });

  it('منتج بلا سعر يبقى مخفياً: لا يُظهَر ولا يُنشأ ظاهراً إلا بسعر', async () => {
    const noPrice = seed.products.find((p) => p.hidden && p.price === 0)!;
    const refused = await owner.patch(`/admin/products/${noPrice.id}`, { hidden: false });
    expect(refused.status).toBe(400);
    expect(refused.data.error).toContain('حدّد سعر');
    expect(productOf(await full(), noPrice.id).hidden).toBe(true);
    const shown = await owner.patch(`/admin/products/${noPrice.id}`, { hidden: false, price: 12000 });
    expect(shown.status).toBe(200);
    expect(productOf(shown.data.catalog, noPrice.id)).toMatchObject({ price: 12000 });
    expect(productOf(shown.data.catalog, noPrice.id).hidden).toBeFalsy();
    const created = await owner.post('/admin/products', {
      ...draft,
      id: 'p-free',
      slug: 'free',
      sku: 'F-1',
      price: 0,
      image: '/images/x.jpg',
    });
    expect(created.status).toBe(400);
    // back to the seeded state for the tests that follow
    expect((await owner.patch(`/admin/products/${noPrice.id}`, { hidden: true, price: 0 })).status).toBe(200);
  });

  it('يحفظ الفيديو ومصدر إنستغرام والألوان، ويحذف الحقول المجهولة', async () => {
    const reply = await owner.patch(`/admin/products/${first.id}`, {
      videos: ['/uploads/2026/10/aaaaaaaaaaaaaaaaaaaa.mp4'],
      source: 'ig:17900000000000001',
      sourceUrl: 'https://www.instagram.com/p/AAA/',
      unknownField: 'x',
      customColors: [
        { name: 'أزرق ملكي', hex: '#1F3A93' },
        { name: 'أزرق ملكي', hex: '#1f3a94' },
        { name: 'زيتي', hex: '#556b2f' },
      ],
    });
    expect(reply.status).toBe(200);
    const p = productOf(reply.data.catalog, first.id);
    expect(p.videos).toHaveLength(1);
    expect(p.source).toBe('ig:17900000000000001');
    expect(p).not.toHaveProperty('unknownField');
    expect(p.customColors).toEqual([
      { name: 'أزرق ملكي', hex: '#1f3a94' },
      { name: 'زيتي', hex: '#556b2f' },
    ]);
  });

  it.each([
    ['درجة لون فيها حقن CSS', { customColors: [{ name: 'أحمر', hex: 'red;background:url(x)' }] }],
    ['مسار صورة فيه علامات تنصيص', { image: '/images/x.jpg" onerror="alert(1)' }],
    ['سعر سالب', { price: -1 }],
  ])('يرفض: %s', async (_label, patch) => {
    expect((await owner.patch(`/admin/products/${first.id}`, patch)).status).toBe(400);
  });

  it('منتج غير موجود ← 404', async () => {
    expect((await owner.patch('/admin/products/nope', { price: 1 })).status).toBe(404);
  });

  it('الاستيراد دفعة واحدة: أقسام ومنتجات معاً أو لا شيء، وبصلاحية الأقسام', async () => {
    const batch = {
      categories: [{ slug: 'imported', name: 'مستورد', title: 'مستورد', description: 'د', image: '' }],
      products: [{ ...draft, id: 'p-ig-1', slug: 'ig-one', sku: 'IG-1', category: 'imported', image: '/images/x.jpg' }],
    };
    expect((await prod.post('/admin/catalog/import', batch)).status).toBe(403);
    const broken = { ...batch, products: [...batch.products, { ...batch.products[0], id: 'p-ig-2', slug: 'ig-one' }] };
    expect((await owner.post('/admin/catalog/import', broken)).status).toBe(409);
    expect((await full()).categories.map((c: Json) => c.slug)).not.toContain('imported');
    const ok = await owner.post('/admin/catalog/import', batch);
    expect(ok.status).toBe(200);
    expect(productOf(ok.data.catalog, 'p-ig-1').category).toBe('imported');
  });

  it('كل تعديل يحفظ نسخة من الكتالوج قبله', async () => {
    const count = await store.db.catalogSnapshot.count();
    await owner.patch(`/admin/products/${first.id}`, { price: 4600 });
    expect(await store.db.catalogSnapshot.count()).toBe(Math.min(count + 1, 30));
  });
});

describe('الإعدادات والهوية', () => {
  it('حفظ الهوية لا يمس إعدادات البيع، والعكس', async () => {
    const before = (await full()).settings;
    const branding = {
      logo: '/uploads/2026/10/bbbbbbbbbbbbbbbbbbbb.png',
      logoTint: true,
      showWordmark: false,
      bodyFont: { preset: 'cairo' },
      headingFont: { name: 'خطي', regular: '/uploads/fonts/cccccccccccccccccccc.woff2' },
    };
    const saved = await owner.put('/admin/settings/branding', branding);
    expect(saved.status).toBe(200);
    expect(saved.data.catalog.settings.branding).toMatchObject({ logoTint: true, showWordmark: false, bodyFont: { preset: 'cairo' } });
    expect(saved.data.catalog.settings.shippingFee).toBe(before.shippingFee);

    const store1 = await owner.put('/admin/settings/store', { ...before, shippingFee: 6000, unknownSetting: 'x' });
    expect(store1.data.catalog.settings.shippingFee).toBe(6000);
    expect(store1.data.catalog.settings).not.toHaveProperty('unknownSetting');
    expect(store1.data.catalog.settings.branding).toMatchObject({ logoTint: true });
  });

  it.each([
    ['رابط خط غير آمن', 'branding', { headingFont: { name: 'x', regular: "/uploads/fonts/x.woff2');}body{display:none" } }],
    ['خط غير معروف', 'branding', { bodyFont: { preset: 'comic' } }],
    ['رابط «/\\» الذي يفتحه المتصفح كموقع خارجي', 'store', { heroImage: '/\\evil.example.com/x.png' }],
    ['نسبة قسيمة خارج الحدود', 'store', { coupons: { BIG: { percent: 100, label: '' } } }],
  ])('يرفض: %s', async (_label, section, body) => {
    expect((await owner.put(`/admin/settings/${section}`, body)).status).toBe(400);
  });

  it('مدخل المنتجات لا يعدّل الهوية', async () => {
    expect((await prod.put('/admin/settings/branding', {})).status).toBe(403);
  });
});
