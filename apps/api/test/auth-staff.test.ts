/** الدخول وإعداد المالك وفريق العمل والصلاحيات والجلسات وحدود المحاولات. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { starterCatalog } from '@iris/database';
import { OWNER, orderBody, SETUP_CODE, staffInput, startStore, type Client, type Store } from './harness.js';

let store: Store;
let owner: Client;
const catalog = starterCatalog();
const product = catalog.products.find((p) => p.stock > 1 && !p.hidden && !catalog.categories.find((c) => c.slug === p.category)?.hidden)!;

const staffAccounts = {
  orders1: staffInput('orders1', 'orders-pass-1', { orders: 'edit', products: 'view', categories: 'view' }),
  prod1: staffInput('prod1', 'prod-pass-1', { products: 'edit' }),
  cats1: staffInput('cats1', 'cats-pass-1', { categories: 'edit' }),
  viewer: staffInput('viewer', 'look-only-pass-1', { orders: 'view', products: 'view', categories: 'view', settings: 'view' }),
};
const staff: Record<string, Client> = {};
const ids: Record<string, string> = {};

beforeAll(async () => {
  store = await startStore();
});
afterAll(async () => {
  await store?.close();
});

describe('أول تشغيل: إنشاء حساب المالك', () => {
  it('لا يوجد حساب افتراضي، والمتجر يطلب الإعداد', async () => {
    const me = await store.client().get('/auth/me');
    expect(me.data).toEqual({ ok: true, admin: null, setupRequired: true });
    const guess = await store.client('10.1.0.1').login('owner', 'demo1234');
    expect(guess.status).toBe(401);
  });

  it('يرفض رمز إعداد خاطئاً وكلمة مرور ضعيفة', async () => {
    const wrong = await store.client('10.1.0.2').post('/setup', { code: 'AAAA-BBBB', ...OWNER });
    expect(wrong.status).toBe(403);
    const weak = await store.client('10.1.0.2').post('/setup', { code: SETUP_CODE, ...OWNER, password: 'password123' });
    expect(weak.status).toBe(400);
  });

  it('ينشئ المالك مرة واحدة فقط ويفتح جلسة بكوكي محمي', async () => {
    const client = store.client('10.9.9.9');
    const made = await client.post('/setup', { code: SETUP_CODE, ...OWNER });
    expect(made.status).toBeLessThan(300);
    expect(made.data.admin.role).toBe('owner');
    const cookie = made.headers.getSetCookie().find((c) => c.startsWith('iris_session='))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    const again = await store.client('10.1.0.3').post('/setup', { code: SETUP_CODE, ...OWNER, username: 'second' });
    expect(again.status).toBe(409);
    expect((await client.get('/auth/me')).data.admin.permissions.settings).toBe('edit');
    owner = client;
  });

  it('كلمات المرور والرموز تُخزَّن مُجزَّأة لا كما هي', async () => {
    const user = await store.db.user.findUniqueOrThrow({ where: { username: OWNER.username } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    const session = await store.db.session.findFirstOrThrow({ where: { userId: user.id } });
    expect(owner.cookie).not.toContain(session.tokenHash);
  });
});

describe('تسجيل الدخول', () => {
  it('كلمة مرور خاطئة ← 401 برسالة عربية', async () => {
    const bad = await store.client('10.2.0.1').login(OWNER.username, 'wrong-password');
    expect(bad.status).toBe(401);
    expect(bad.data).toEqual({ ok: false, error: 'البريد الإلكتروني أو رقم الهاتف أو كلمة المرور غير صحيحة.' });
  });

  it('بلا X-Requested-With ← 403، ومن مصدر آخر ← 403', async () => {
    const body = { username: OWNER.username, password: OWNER.password };
    const noHeader = await store.client('10.2.0.2').post('/auth/login', body, { csrf: false });
    expect(noHeader.status).toBe(403);
    const cross = await store.client('10.2.0.2').post('/auth/login', body, { headers: { Origin: 'https://evil.example.com' } });
    expect(cross.status).toBe(403);
  });

  it('الخروج يلغي الجلسة في الخادم', async () => {
    const other = store.client('10.2.0.3');
    expect((await other.login(OWNER.username, OWNER.password)).status).toBe(200);
    const cookie = other.cookie;
    expect((await other.post('/auth/logout')).status).toBe(200);
    other.cookie = cookie; // كوكي مسروق بعد الخروج
    expect((await other.get('/auth/me')).data.admin).toBeNull();
    expect((await other.get('/admin/orders')).status).toBe(401);
  });
});

describe('فريق العمل', () => {
  it.each([
    ['اسم دخول غير صالح', { username: 'A B' }, 400],
    ['اسم المالك محجوز', { username: OWNER.username }, 409],
    ['كلمة مرور قصيرة', { password: 'short' }, 400],
    ['اسم الموظف مطلوب', { name: '' }, 400],
  ])('يرفض: %s', async (_label, change, status) => {
    const reply = await owner.post('/admin/staff', { ...staffAccounts.orders1, ...change });
    expect(reply.status).toBe(status);
  });

  it.each([
    ['شائعة', 'password123'],
    ['أرقام متتالية', '12345678'],
    ['حرف مكرر', 'aaaaaaaaaa'],
    ['تحتوي اسم الدخول', 'lockme-2026!'],
  ])('يرفض كلمة مرور ضعيفة: %s', async (_label, password) => {
    const reply = await owner.post('/admin/staff', staffInput('lockme', password, {}));
    expect(reply.status).toBe(400);
  });

  it('ينشئ الحسابات، ويرفض المكرر، ولا يعيد كلمات المرور', async () => {
    for (const account of Object.values(staffAccounts)) {
      const reply = await owner.post('/admin/staff', account);
      expect(reply.status, account.username).toBe(200);
      expect(reply.data.users.map((u: { username: string }) => u.username)).toContain(account.username);
    }
    expect((await owner.post('/admin/staff', staffAccounts.orders1)).status).toBe(409);
    const list = await owner.get('/admin/staff');
    expect(JSON.stringify(list.data)).not.toMatch(/passwordHash|argon2|"password"/);
    for (const u of list.data.users) ids[u.username] = u.id;
  });

  it('كل موظف يدخل بصلاحياته', async () => {
    let n = 1;
    for (const [name, account] of Object.entries(staffAccounts)) {
      staff[name] = store.client(`10.3.0.${n++}`);
      const reply = await staff[name].login(account.username, account.password);
      expect(reply.status, name).toBe(200);
      expect(reply.data.admin.role).toBe('staff');
      expect(reply.data.admin.permissions).toEqual(account.permissions);
    }
  });
});

describe('مصفوفة الصلاحيات', () => {
  let orderId: number;
  beforeAll(async () => {
    const reply = await store.client('10.4.0.1').post('/orders', orderBody(product.id, '07701234567'));
    expect(reply.status).toBe(200);
    orderId = reply.data.order.id;
  });

  const cases: Array<[string, string, string, (() => unknown) | undefined, number]> = [
    ['orders1', 'GET', '/admin/orders', undefined, 200],
    ['orders1', 'PATCH', '/admin/orders/ID/status', () => ({ status: 'confirmed' }), 200],
    ['orders1', 'PATCH', '/admin/products/P', () => ({ price: 1 }), 403],
    ['orders1', 'GET', '/admin/staff', undefined, 403],
    ['orders1', 'POST', '/admin/system/reset', () => ({ password: OWNER.password, confirm: 'إعادة ضبط المتجر' }), 403],
    ['orders1', 'GET', '/admin/instagram/media', undefined, 403],
    ['orders1', 'GET', '/admin/analytics/overview', undefined, 403],
    ['orders1', 'GET', '/admin/customers', undefined, 403],
    ['viewer', 'GET', '/admin/orders', undefined, 200],
    ['viewer', 'GET', '/admin/inventory', undefined, 200],
    ['viewer', 'PATCH', '/admin/orders/ID/status', () => ({ status: 'preparing' }), 403],
    ['viewer', 'PATCH', '/admin/products/P', () => ({ price: 1 }), 403],
    ['viewer', 'PUT', '/admin/settings/store', () => ({ shippingFee: 1 }), 403],
    ['prod1', 'GET', '/admin/orders', undefined, 403],
    ['prod1', 'POST', '/admin/staff', () => staffAccounts.orders1, 403],
    ['prod1', 'POST', '/admin/instagram/connection', () => ({ token: 'x'.repeat(60) }), 403],
    ['prod1', 'PUT', '/admin/settings/store', () => ({ shippingFee: 1 }), 403],
    ['prod1', 'PATCH', '/admin/categories/C', () => ({ name: 'اسم مخترق' }), 403],
    ['cats1', 'GET', '/admin/instagram', undefined, 403],
    ['cats1', 'PATCH', '/admin/products/P', () => ({ price: 1 }), 403],
  ];

  it.each(cases.map((c) => ({ title: `${c[0]} ${c[1]} ${c[2]} ← ${c[4]}`, c })))(
    '$title',
    async ({ c: [who, method, route, body, expected] }) => {
      const path = route.replace('ID', String(orderId)).replace('/P', `/${product.id}`).replace('/C', `/${product.category}`);
      const reply = await staff[who].call(method, path, { body: body?.() });
      expect(reply.status).toBe(expected);
    },
  );

  it('زائر بلا دخول ← 401 على كل مسارات الإدارة', async () => {
    const anon = store.client('10.4.0.2');
    for (const path of ['/admin/orders', '/admin/catalog', '/admin/staff', '/admin/inventory', '/admin/instagram']) {
      expect((await anon.get(path)).status, path).toBe(401);
    }
  });

  it('لم يتغير شيء مما رُفض', async () => {
    const full = (await owner.get('/admin/catalog')).data.catalog;
    expect(full.products.find((p: { id: string }) => p.id === product.id).price).toBe(product.price);
    expect(full.categories.find((c: { slug: string }) => c.slug === product.category).name).not.toBe('اسم مخترق');
  });
});

describe('الجلسات وكلمات المرور', () => {
  it('الموظف يغيّر كلمة مروره وتبقى جلسته الحالية', async () => {
    const changed = await staff.viewer.post('/auth/password', { current: 'look-only-pass-1', next: 'look-only-pass-2' });
    expect(changed.status).toBe(200);
    expect((await staff.viewer.get('/admin/orders')).status).toBe(200);
    expect((await store.client('10.5.0.1').login('viewer', 'look-only-pass-1')).status).toBe(401);
  });

  it('إيقاف الموظف يخرجه فوراً ويمنع دخوله', async () => {
    const off = await owner.patch(`/admin/staff/${ids.orders1}`, { ...staffAccounts.orders1, password: '', active: false });
    expect(off.status).toBe(200);
    expect(off.data.users.find((u: { id: string }) => u.id === ids.orders1).active).toBe(false);
    expect((await staff.orders1.get('/admin/orders')).status).toBe(401);
    expect((await store.client('10.5.0.2').login('orders1', 'orders-pass-1')).status).toBe(403);
  });

  it('تعيين المالك كلمة مرور جديدة ينهي جلسات الموظف', async () => {
    const reply = await owner.patch(`/admin/staff/${ids.prod1}`, { ...staffAccounts.prod1, password: 'prod-pass-NEW' });
    expect(reply.status).toBe(200);
    expect((await staff.prod1.get('/admin/instagram')).status).toBe(401);
    expect((await staff.prod1.login('prod1', 'prod-pass-NEW')).status).toBe(200);
  });

  it('تعديل الصلاحيات يسري على الجلسة القائمة فوراً', async () => {
    const reply = await owner.patch(`/admin/staff/${ids.prod1}`, {
      ...staffAccounts.prod1,
      password: '',
      permissions: { ...staffAccounts.prod1.permissions, orders: 'view' },
    });
    expect(reply.status).toBe(200);
    expect((await staff.prod1.get('/admin/orders')).status).toBe(200);
  });

  it('حذف الموظف ينهي دخوله', async () => {
    expect((await owner.delete(`/admin/staff/${ids.cats1}`)).status).toBe(200);
    expect((await staff.cats1.get('/admin/catalog')).status).toBe(401);
    expect((await owner.delete(`/admin/staff/${ids.cats1}`)).status).toBe(404);
  });

  it('تغيير كلمة مرور المالك ينهي جلساته الأخرى ويبقي الحالية', async () => {
    const second = store.client('10.5.0.3');
    expect((await second.login(OWNER.username, OWNER.password)).status).toBe(200);
    const weak = await owner.post('/auth/password', { current: OWNER.password, next: 'qwerty123' });
    expect(weak.status).toBe(400);
    const next = 'Garnet-Sky-2026!';
    expect((await owner.post('/auth/password', { current: OWNER.password, next })).status).toBe(200);
    expect((await second.get('/auth/me')).data.admin).toBeNull();
    expect((await owner.get('/auth/me')).data.admin.role).toBe('owner');
    expect((await store.client('10.5.0.4').login(OWNER.username, OWNER.password)).status).toBe(401);
    expect((await store.client('10.5.0.5').login(OWNER.username, next)).status).toBe(200);
  });
});

describe('حدود المحاولات', () => {
  it('20 محاولة خاطئة من 20 جهازاً توقف الحساب حتى بكلمة المرور الصحيحة', async () => {
    const password = 'Garnet-Sky-71';
    expect((await owner.post('/admin/staff', staffInput('lockme', password, {}))).status).toBe(200);
    for (let i = 0; i < 20; i++) await store.client(`198.51.100.${i + 1}`).login('lockme', `wrong-guess-${i}`);
    expect((await store.client('203.0.113.9').login('lockme', password)).status).toBe(429);
  });

  it('30 دخولاً متوازياً من جهاز واحد: 5 فقط تصل إلى فحص كلمة المرور', async () => {
    const replies = await Promise.all(
      Array.from({ length: 30 }, (_, i) => store.client('198.18.0.7').login(`race-${i}`, `Wrong-pass-${i}`)),
    );
    expect(replies.filter((r) => r.status === 401)).toHaveLength(5);
    expect(replies.filter((r) => r.status === 429)).toHaveLength(25);
  });

  it('30 دخولاً متوازياً على حساب واحد من أجهزة مختلفة: 20 فقط تُفحص', async () => {
    const replies = await Promise.all(
      Array.from({ length: 30 }, (_, i) => store.client(`198.18.1.${i + 1}`).login('race-account', `Wrong-pass-${i}`)),
    );
    expect(replies.filter((r) => r.status === 401)).toHaveLength(20);
    expect(replies.filter((r) => r.status === 429)).toHaveLength(10);
  });
});

describe('استرجاع حساب المالك من سطر الأوامر', () => {
  it('يحذف المالك وجلساته ويصدر رمز إعداد جديداً، والبيانات باقية', async () => {
    const before = await store.db.order.count();
    process.env.OWNER_SETUP_CODE = 'NEW1-CODE';
    await import('../src/cli/reset-owner.js');
    expect((await owner.get('/auth/me')).data).toMatchObject({ admin: null, setupRequired: true });
    const again = await store.client('10.7.0.1').post('/setup', { code: 'NEW1-CODE', ...OWNER });
    expect(again.status).toBeLessThan(300);
    expect(await store.db.order.count()).toBe(before);
    expect(await store.db.user.count({ where: { role: 'staff' } })).toBeGreaterThan(0);
  });
});
