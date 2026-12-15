/** إعادة ضبط المتجر، الترويسات، الرفض الافتراضي لكل المسارات، حد الطلبات العام، التوثيق، وإعدادات البيئة. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { starterCatalog } from '@iris/database';
import { loadEnv } from '../src/config/env.js';
import { fileForm, PNG } from './fixtures.js';
import { OWNER, orderBody, staffInput, startStore, type Client, type Json, type Store } from './harness.js';

const seed = starterCatalog();
const product = seed.products.find((p) => p.stock > 1 && !p.hidden)!;
const PHRASE = 'إعادة ضبط المتجر';

describe('إعادة ضبط المتجر', () => {
  let store: Store;
  let owner: Client;
  let staff: Client;
  let uploaded = '';
  const reset = (extra: Record<string, unknown>) =>
    owner.post('/admin/system/reset', { password: OWNER.password, confirm: PHRASE, ...extra });

  beforeAll(async () => {
    store = await startStore();
    owner = await store.owner();
    await owner.post('/admin/staff', staffInput('prod1', 'prod-pass-1', { products: 'edit', orders: 'view' }));
    staff = store.client('10.1.0.1');
    await staff.login('prod1', 'prod-pass-1');
    uploaded = (await owner.call('POST', '/admin/uploads', { form: fileForm(PNG) })).data.url;
    await store.client('10.1.0.2').post('/orders', orderBody(product.id, '07701234567'));
  });
  afterAll(async () => {
    await store?.close();
  });

  it('يرفض عبارة خاطئة وكلمة مرور خاطئة (403 لا 401) ويبقى المالك داخلاً', async () => {
    expect((await reset({ confirm: 'اعادة ضبط' })).status).toBe(400);
    expect((await reset({ password: 'nope-nope' })).status).toBe(403);
    expect((await owner.get('/auth/me')).data.admin.role).toBe('owner');
    expect(await store.db.order.count()).toBe(1);
  });

  it('متجر فارغ: يحذف الطلبات والزبائن والفريق والملفات، ويحفظ نسخة', async () => {
    const reply = await reset({ mode: 'empty' });
    expect(reply.status).toBe(200);
    expect(reply.data.catalog).toMatchObject({ categories: [], products: [] });
    expect(reply.data.catalog.settings.coupons).toEqual({});
    expect((await owner.get('/admin/orders')).data.orders).toEqual([]);
    expect((await owner.get('/admin/customers')).data.customers).toEqual([]);
    expect((await owner.get('/admin/staff')).data.users).toEqual([]);
    expect((await staff.get('/admin/orders')).status).toBe(401);
    expect((await store.client().get(uploaded)).status).toBe(404);
    expect(existsSync(store.uploadDir)).toBe(true);
    expect(await readdir(store.uploadDir)).toEqual([]);
    const snapshot = await store.db.catalogSnapshot.findFirstOrThrow({ where: { reason: 'reset' }, orderBy: { id: 'desc' } });
    const data = snapshot.data as Json;
    expect(data.orders).toHaveLength(1);
    expect(data.catalog.products.length).toBe(seed.products.length);
    expect(JSON.stringify(data)).not.toContain('argon2');
    expect((await owner.get('/auth/me')).data.admin.role).toBe('owner');
  });

  it('المتجر الفارغ يرفض الطلبات', async () => {
    expect((await store.client('10.1.0.3').post('/orders', orderBody(product.id, '07701234567'))).status).toBe(409);
  });

  it('المحتوى الافتتاحي، وأرقام الطلبات تبدأ من جديد', async () => {
    const reply = await reset({ mode: 'starter' });
    expect(reply.data.catalog.products).toHaveLength(seed.products.length);
    const order = await store.client('10.1.0.4').post('/orders', orderBody(product.id, '07701234567'));
    expect(order.data.order.id).toBe(1055);
  });

  it('خمس محاولات خاطئة ثم 429 حتى بكلمة المرور الصحيحة', async () => {
    for (let i = 0; i < 5; i++) expect((await reset({ password: `wrong-${i}` })).status).toBe(403);
    expect((await reset({})).status).toBe(429);
  });
});

describe('الأمان العام', () => {
  let store: Store;

  /** كل ما يُسمح به دون دخول. أي مسار جديد خارج القائمة يجب أن يرد 401 على الزائر. */
  const PUBLIC = new Set([
    'get /api/v1/health/live',
    'get /api/v1/health/ready',
    'get /api/v1/catalog',
    'post /api/v1/coupons/check',
    'post /api/v1/orders',
    'post /api/v1/orders/track',
    'post /api/v1/auth/login',
    'post /api/v1/auth/logout',
    'post /api/v1/auth/password-reset/request',
    'post /api/v1/auth/password-reset/confirm',
    'get /api/v1/auth/me',
    'get /api/v1/setup',
    'post /api/v1/setup',
  ]);

  beforeAll(async () => {
    store = await startStore();
  });
  afterAll(async () => {
    await store?.close();
  });

  it('الصحة تعمل وقاعدة البيانات متصلة', async () => {
    expect((await store.client().get('/health/live')).data).toEqual({ ok: true, status: 'up' });
    expect((await store.client().get('/health/ready')).data).toEqual({ ok: true, status: 'ready' });
  });

  it('ترويسات الأمان على الردود', async () => {
    const { headers } = await store.client().get('/catalog');
    expect(headers.get('x-frame-options')).toBe('DENY');
    expect(headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('cache-control')).toBe('no-store');
    expect(headers.get('x-powered-by')).toBeNull();
    expect(headers.get('access-control-allow-origin')).toBeNull();
  });

  it('مسار مجهول ← 404 بالشكل نفسه', async () => {
    const reply = await store.client().get('/nothing-here');
    expect(reply.status).toBe(404);
    expect(reply.data).toEqual({ ok: false, error: 'المسار غير موجود.' });
  });

  it('JSON متداخل بعمق مفرط ← 400', async () => {
    const deep = `${'{"a":'.repeat(60)}1${'}'.repeat(60)}`;
    expect((await store.client().post('/coupons/check', deep)).status).toBe(400);
  });

  it('الرفض افتراضي: كل مسار موثّق غير العام يتطلب دخولاً', async () => {
    const doc = (await store.client().get('/docs/openapi.json')).data;
    const operations = Object.entries<Record<string, unknown>>(doc.paths).flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => [method, path] as const),
    );
    expect(operations.length).toBeGreaterThan(35);
    const wrong: string[] = [];
    for (const [method, path] of operations) {
      const url = path.replace(/^\/api\/v1/, '').replace(/\{[^}]+\}/g, '1');
      const reply = await store.client('10.50.0.1').call(method.toUpperCase(), url, method === 'get' ? {} : { body: {} });
      const isPublic = PUBLIC.has(`${method} ${path}`);
      if (isPublic ? reply.status === 401 && !path.endsWith('/login') : reply.status !== 401)
        wrong.push(`${method} ${path} → ${reply.status}`);
    }
    expect(wrong).toEqual([]);
    for (const known of PUBLIC) expect(operations.map(([m, p]) => `${m} ${p}`)).toContain(known);
  });

  it('توثيق Swagger يصف جسم الطلب من مخططات التحقق', async () => {
    const doc = (await store.client().get('/docs/openapi.json')).data;
    const order = doc.paths['/api/v1/orders'].post.requestBody.content['application/json'].schema;
    expect(order.properties).toHaveProperty('lines');
    expect(doc.components.schemas).toHaveProperty('Order');
    expect(doc.components.securitySchemes).toBeDefined();
  });
});

describe('حد الطلبات العام', () => {
  let store: Store;
  beforeAll(async () => {
    store = await startStore({ env: { THROTTLE_LIMIT: '5' } });
  });
  afterAll(async () => {
    await store?.close();
  });

  it('الطلب السادس في الدقيقة ← 429، وفحوص الصحة مستثناة', async () => {
    const client = store.client('10.60.0.1');
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await client.get('/catalog')).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429, 429]);
    expect((await client.get('/health/live')).status).toBe(200);
    expect((await store.client('10.60.0.2').get('/catalog')).status).toBe(200);
  });
});

describe('الإنتاج وإعدادات البيئة', () => {
  const base = { DATABASE_URL: 'postgresql://x', APP_SECRET: 'a'.repeat(40) };

  it('يرفض سراً قصيراً أو نموذجياً في الإنتاج', () => {
    expect(() => loadEnv({ ...base, APP_SECRET: 'short' })).toThrow(/APP_SECRET/);
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', APP_SECRET: 'change-me-change-me-change-me-change-me' })).toThrow(
      /placeholder/,
    );
    expect(() => loadEnv({ APP_SECRET: base.APP_SECRET })).toThrow(/DATABASE_URL/);
  });

  it('التوثيق مطفأ في الإنتاج ما لم يُفعَّل', () => {
    expect(loadEnv({ ...base, NODE_ENV: 'production' }).apiDocs).toBe(false);
    expect(loadEnv({ ...base, NODE_ENV: 'production', ENABLE_API_DOCS: 'true' }).apiDocs).toBe(true);
  });

  it('خلف HTTPS: كوكي الجلسة Secure، ولا توثيق', async () => {
    const store = await startStore({ env: { NODE_ENV: 'production', SITE_URL: 'https://shop.example.test' } });
    try {
      const client = store.client('10.70.0.1');
      const made = await client.post('/setup', { code: 'TEST-CODE', ...OWNER }, { headers: { Origin: 'https://shop.example.test' } });
      expect(made.status).toBeLessThan(300);
      expect(made.headers.getSetCookie().join()).toMatch(/Secure/);
      expect((await client.get('/docs/openapi.json')).status).toBe(404);
    } finally {
      await store.close();
    }
  });
});
