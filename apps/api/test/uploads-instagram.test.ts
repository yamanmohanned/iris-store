/** رفع الملفات وتقديمها، والاستيراد من إنستغرام مقابل واجهة وهمية (لا اتصال خارجي). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readdir } from 'node:fs/promises';
import { starterCatalog } from '@iris/database';
import { big, fileForm, MP4, PNG, WOFF2 } from './fixtures.js';
import { staffInput, startStore, type Client, type Json, type Store } from './harness.js';

const CDN = 'https://scontent.cdninstagram.com/v/t51/';
const GOOD_TOKEN = `IGAA${'x'.repeat(60)}`;
const REFRESHED = `IGAA${'r'.repeat(60)}`;
const MB = 1024 * 1024;

const graphMedia = [
  {
    id: '17900000000000001',
    caption: 'تطقيم كبلز 😣🤍\nطلاء ثابت سعر السيت 12,000 🇮🇶',
    media_type: 'CAROUSEL_ALBUM',
    permalink: 'https://www.instagram.com/p/AAA/',
    timestamp: '2026-06-29T10:00:00+0000',
    children: {
      data: [
        { id: '17900000000000011', media_type: 'IMAGE', media_url: `${CDN}a.jpg` },
        { id: '17900000000000012', media_type: 'IMAGE', media_url: `${CDN}b.jpg` },
      ],
    },
  },
  {
    id: '17900000000000002',
    caption: 'كلادة الذكريات السعر حسب الموديل من ( 6,000-8,000)',
    media_type: 'VIDEO',
    media_url: `${CDN}v.mp4`,
    thumbnail_url: `${CDN}v.jpg`,
    permalink: 'https://www.instagram.com/reel/BBB/',
    timestamp: '2026-10-11T10:00:00+0000',
  },
  {
    id: '17900000000000003',
    caption: 'evil',
    media_type: 'IMAGE',
    media_url: 'https://evil.example.com/x.jpg',
    permalink: '',
    timestamp: '',
  },
  { id: '17900000000000004', caption: 'redirect', media_type: 'IMAGE', media_url: `${CDN}redirect.jpg`, permalink: '', timestamp: '' },
];

const requested: string[] = [];

const fakeGraph = (async (input: Parameters<typeof fetch>[0]) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  requested.push(url.hostname + url.pathname);
  const reply = (data: unknown) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
  if (url.hostname === 'scontent.cdninstagram.com') {
    if (url.pathname.endsWith('redirect.jpg'))
      return new Response(null, { status: 302, headers: { location: 'https://evil.example.com/x.jpg' } });
    return new Response((url.pathname.endsWith('.mp4') ? MP4 : PNG) as unknown as ArrayBuffer);
  }
  if (url.hostname !== 'graph.instagram.com') throw new Error(`unexpected fetch ${url.hostname}`);
  const token = url.searchParams.get('access_token');
  if (token !== GOOD_TOKEN && token !== REFRESHED) return reply({ error: { code: 190, message: 'Invalid OAuth access token' } });
  const last = url.pathname.split('/').pop();
  if (last === 'refresh_access_token') return reply({ access_token: REFRESHED, expires_in: 5_184_000 });
  if (last === 'me') return reply({ user_id: '1784', username: 'iris_st0re1', account_type: 'BUSINESS' });
  if (last === 'media') return reply({ data: graphMedia, paging: {} });
  const post = graphMedia.find((m) => m.id === last);
  return post ? reply(post) : reply({ error: { code: 100, message: 'not found' } });
}) as typeof fetch;

let store: Store;
let owner: Client;
let prod: Client;
let cats: Client;
let viewer: Client;

const files = async () => (await readdir(store.uploadDir, { recursive: true, withFileTypes: true })).filter((e) => e.isFile()).length;
const upload = (client: Client, bytes: Uint8Array, kind = '') =>
  client.call('POST', `/admin/uploads${kind ? `?kind=${kind}` : ''}`, { form: fileForm(bytes) });

beforeAll(async () => {
  store = await startStore({ instagram: fakeGraph });
  owner = await store.owner();
  await owner.post('/admin/staff', staffInput('prod1', 'prod-pass-1', { products: 'edit' }));
  await owner.post('/admin/staff', staffInput('cats1', 'cats-pass-1', { categories: 'edit' }));
  await owner.post('/admin/staff', staffInput('viewer', 'look-only-pass-1', { products: 'view', settings: 'view' }));
  prod = store.client('10.1.0.1');
  cats = store.client('10.1.0.2');
  viewer = store.client('10.1.0.3');
  await prod.login('prod1', 'prod-pass-1');
  await cats.login('cats1', 'cats-pass-1');
  await viewer.login('viewer', 'look-only-pass-1');
});
afterAll(async () => {
  await store?.close();
});

describe('الرفع: النوع من توقيع الملف، والحدود، والصلاحية', () => {
  let image = '';
  let video = '';

  it('صورة PNG باسم عشوائي', async () => {
    const reply = await upload(owner, PNG);
    expect(reply.status).toBe(200);
    image = reply.data.url;
    expect(image).toMatch(/^\/uploads\/\d{4}\/\d{2}\/[a-f0-9]{20}\.png$/);
  });

  it('يرفض ملفاً ليس صورة وإن سُمّي jpg', async () => {
    const reply = await upload(owner, new TextEncoder().encode('<?php echo 1; ?> padding'));
    expect(reply.status).toBe(400);
  });

  it('خط WOFF2 يُقبل، وصورة كخط تُرفض', async () => {
    const font = await upload(owner, WOFF2, 'font');
    expect(font.status).toBe(200);
    expect(font.data.url).toMatch(/^\/uploads\/fonts\/[a-f0-9]{20}\.woff2$/);
    expect((await upload(owner, PNG, 'font')).status).toBe(400);
  });

  it('فيديو MP4', async () => {
    const reply = await upload(owner, MP4, 'video');
    expect(reply.status).toBe(200);
    video = reply.data.url;
    expect(video).toMatch(/\.mp4$/);
  });

  it('يرفض الأكبر من الحد (صورة 8MB وفيديو 40MB)', async () => {
    expect((await upload(owner, big(PNG, 8 * MB + 10))).status).toBe(413);
    expect((await upload(owner, big(MP4, 40 * MB + 10), 'video')).status).toBe(413);
  });

  it('الصلاحيات: الشعار للإعدادات، والصور للمنتجات والأقسام', async () => {
    expect((await upload(prod, PNG, 'logo')).status).toBe(403);
    expect((await upload(prod, PNG)).status).toBe(200);
    expect((await upload(cats, PNG)).status).toBe(200);
    expect((await upload(cats, MP4, 'video')).status).toBe(403);
    expect((await upload(viewer, PNG)).status).toBe(403);
    expect((await upload(store.client('10.1.0.9'), PNG)).status).toBe(401);
  });

  it('يقدّم الملف بترويسات تمنع تنفيذ أي شيء فيه', async () => {
    const reply = await store.client().get(image);
    expect(reply.status).toBe(200);
    expect(reply.headers.get('content-type')).toBe('image/png');
    expect(reply.headers.get('content-security-policy')).toContain('sandbox');
    expect(reply.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('يدعم Range للفيديو', async () => {
    const reply = await store.client().call('GET', video, { headers: { Range: 'bytes=0-7' } });
    expect(reply.status).toBe(206);
    expect(reply.headers.get('content-range')).toBe(`bytes 0-7/${MP4.byteLength}`);
  });

  it('لا يقدّم مساراً خارج أسماء الرفع', async () => {
    for (const path of ['/uploads/..%2f..%2fpackage.json', '/uploads/2026/12/readme.txt', '/uploads/fonts/']) {
      expect((await store.client().get(path)).status, path).toBe(404);
    }
  });
});

describe('إنستغرام', () => {
  it('قبل الربط: القائمة تطلب الربط', async () => {
    expect((await prod.get('/admin/instagram/media')).status).toBe(409);
  });

  it('رمز قصير مرفوض، ورمز منتهٍ ← 409 لا 401', async () => {
    expect((await owner.post('/admin/instagram/connection', { token: 'short' })).status).toBe(400);
    expect((await owner.post('/admin/instagram/connection', { token: 'E'.repeat(60) })).status).toBe(409);
  });

  it('الربط للمالك وحده، والرمز يُحفظ مشفّراً', async () => {
    expect((await prod.post('/admin/instagram/connection', { token: GOOD_TOKEN })).status).toBe(403);
    const reply = await owner.post('/admin/instagram/connection', { token: GOOD_TOKEN });
    expect(reply.status).toBe(200);
    expect(reply.data).toMatchObject({ connected: true, username: 'iris_st0re1', accountType: 'BUSINESS' });
    const row = await store.db.instagramConnection.findUniqueOrThrow({ where: { id: 1 } });
    expect(row.tokenCipher).not.toContain(GOOD_TOKEN);
  });

  it('الرمز لا يظهر في أي رد', async () => {
    const status = await prod.get('/admin/instagram');
    expect(status.status).toBe(200);
    expect(JSON.stringify(status.data)).not.toContain(GOOD_TOKEN);
    expect(JSON.stringify((await store.client().get('/catalog')).data)).not.toContain(GOOD_TOKEN);
    expect(JSON.stringify((await owner.get('/admin/catalog')).data)).not.toContain(GOOD_TOKEN);
  });

  it('قائمة المنشورات', async () => {
    const reply = await prod.get('/admin/instagram/media');
    expect(reply.status).toBe(200);
    const posts = reply.data.posts;
    expect(posts).toHaveLength(graphMedia.length);
    expect(posts[0].items).toHaveLength(2);
    expect(posts[1].items[0].type).toBe('VIDEO');
  });

  it('تنزيل صورة مختارة من ألبوم، وفيديو مع غلافه، إلى تخزين المتجر', async () => {
    const before = await files();
    const one = await prod.post('/admin/instagram/fetch', { id: '17900000000000001', childIds: ['17900000000000012'] });
    expect(one.status).toBe(200);
    expect(one.data.media).toHaveLength(1);
    expect(one.data.media[0]).toMatchObject({ kind: 'image' });
    const video = await prod.post('/admin/instagram/fetch', { id: '17900000000000002' });
    expect(video.data.media[0]).toMatchObject({ kind: 'video' });
    expect(video.data.media[0].poster).toMatch(/^\/uploads\//);
    expect(await files()).toBe(before + 3);
    const served = await store.client().get((one.data.media as Json[])[0].url);
    expect(served.status).toBe(200);
  });

  it('يرفض التنزيل من نطاق خارجي، مباشرة أو عبر تحويل', async () => {
    requested.length = 0;
    expect((await prod.post('/admin/instagram/fetch', { id: '17900000000000003' })).status).toBe(502);
    expect((await prod.post('/admin/instagram/fetch', { id: '17900000000000004' })).status).toBe(502);
    expect(requested.some((r) => r.startsWith('evil.example.com'))).toBe(false);
  });

  it('رقم منشور غير صالح ← 400', async () => {
    expect((await prod.post('/admin/instagram/fetch', { id: '../../me' })).status).toBe(400);
  });

  it('يجدّد الرمز تلقائياً بعد أسبوع', async () => {
    await store.db.instagramConnection.update({ where: { id: 1 }, data: { refreshedAt: new Date(Date.now() - 8 * 86_400_000) } });
    const before = await store.db.instagramConnection.findUniqueOrThrow({ where: { id: 1 } });
    requested.length = 0;
    expect((await prod.get('/admin/instagram/media')).status).toBe(200);
    expect(requested).toContain('graph.instagram.com/refresh_access_token');
    const after = await store.db.instagramConnection.findUniqueOrThrow({ where: { id: 1 } });
    expect(after.tokenCipher).not.toBe(before.tokenCipher);
    expect(after.refreshedAt.getTime()).toBeGreaterThan(before.refreshedAt.getTime());
  });

  it('فصل الربط', async () => {
    expect((await prod.delete('/admin/instagram/connection')).status).toBe(403);
    expect((await owner.delete('/admin/instagram/connection')).data).toMatchObject({ connected: false });
    expect(await store.db.instagramConnection.count()).toBe(0);
  });

  it('المنتج المستورد يحفظ مصدره ورابطه', async () => {
    const category = starterCatalog().categories[0].slug;
    const reply = await prod.post('/admin/catalog/import', {
      products: [
        {
          id: 'p-ig-9',
          slug: 'ig-nine',
          sku: 'IG-9',
          name: 'قطعة',
          shortName: 'قطعة',
          category,
          summary: 'و',
          metal: 'فضة',
          price: 1000,
          stock: 1,
          image: '/images/x.jpg',
          source: 'ig:17900000000000001',
          sourceUrl: 'https://www.instagram.com/p/AAA/',
        },
      ],
    });
    expect(reply.status).toBe(200);
    expect(reply.data.catalog.products.find((p: Json) => p.id === 'p-ig-9')).toMatchObject({ source: 'ig:17900000000000001' });
  });
});
