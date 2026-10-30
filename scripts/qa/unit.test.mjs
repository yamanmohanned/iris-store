/**
 * اختبارات وحدات لقواعد الأمان والمنطق التجاري المشتركة (بلا خادم ولا متصفح):
 *
 *   node --test scripts/qa/unit.test.mjs        (أو npm test مع فحص العقد)
 *
 * كل قاعدة هنا لها نظير في PHP يفحصه scripts/qa/api-contract.mjs على خادم حقيقي.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allows, cleanPermissions, passwordProblem } from '../../src/lib/permissions.ts';
import { rateLimited } from '../../server/core/base.ts';
import { mediaUrl } from '../../server/core/catalog.ts';
import { phone, publicOrder } from '../../server/core/orders.ts';
import { sniff } from '../../server/core/uploads.ts';
import { inlineScriptHashes } from '../deploy/csp.mjs';

test('كلمات المرور: الضعيفة مرفوضة والقوية مقبولة', () => {
  for (const [pw, user] of [
    ['short1', ''],
    ['password123', ''],
    ['12345678', ''],
    ['abcdefgh', ''],
    ['aaaaaaaaaa', ''],
    ['owner-shop-77', 'owner'],
    ['x'.repeat(129), ''],
  ]) {
    assert.notEqual(passwordProblem(pw, user), null, `${pw} يجب أن تُرفض`);
  }
  assert.equal(passwordProblem('Garnet-Sky-71', 'owner'), null);
});

test('الصلاحيات: التعديل يتضمن العرض، والقيم المجهولة تصبح none', () => {
  const p = cleanPermissions({ orders: 'edit', products: 'view', categories: 'admin', extra: 'edit' });
  assert.deepEqual(p, { orders: 'edit', products: 'view', categories: 'none', settings: 'none' });
  assert.equal(allows(p, 'orders', 'view'), true);
  assert.equal(allows(p, 'products', 'edit'), false);
  assert.equal(allows(p, 'categories', 'view'), false);
});

test('رقم الهاتف العراقي يُوحَّد أو يُرفض', () => {
  for (const v of ['07701234567', '+964 770 123 4567', '009647701234567', '7701234567']) assert.equal(phone(v), '07701234567');
  for (const v of ['0770123456', '06701234567', '', null, '07701234567x9']) assert.equal(phone(v), null);
});

test('التتبع العام لا يعيد اسم الزبون ولا عنوانه', () => {
  const order = {
    id: 1060,
    createdAt: '2026-10-30T10:00:00Z',
    status: 'shipped',
    customer: { name: 'زبونة', phone: '07701234567', email: 'a@b.iq' },
    delivery: { governorate: 'بغداد', district: 'الكرادة', landmark: 'قرب الجسر', notes: 'بعد الخامسة' },
    payment: 'cod',
    lines: [{ productId: 'p1', name: 'قلادة', sku: '', image: '/x.jpg', qty: 1, price: 8000 }],
    subtotal: 8000,
    discount: 0,
    shipping: 5000,
    total: 13000,
  };
  const out = publicOrder(order);
  assert.equal('customer' in out, false);
  assert.equal('delivery' in out, false);
  assert.deepEqual(Object.keys(out).sort(), ['createdAt', 'discount', 'id', 'lines', 'payment', 'shipping', 'status', 'subtotal', 'total']);
});

test('روابط الصور: مسار داخلي أو https فقط، بلا ما يكسر السمات', () => {
  for (const ok of ['/images/instagram/swan-box.jpg', '/uploads/2026/10/abcdef.webp', 'https://cdn.example.com/a.jpg?x=1', ''])
    assert.equal(mediaUrl(ok), ok);
  for (const bad of [
    '//evil.example/x.png',
    '/\\evil.example/x.png',
    'javascript:alert(1)',
    'http://plain.example/x.jpg',
    '/images/x.jpg" onerror="x',
    '/images/a b.jpg',
    '/images/../api/data/orders.php',
    '/<svg>',
  ])
    assert.throws(() => mediaUrl(bad), undefined, bad);
});

test('حد المحاولات لا يُتجاوز بطلبات متوازية', async () => {
  const data = new Map();
  const tick = () => new Promise((r) => setImmediate(r));
  const kv = {
    getJSON: async (k) => (await tick(), data.has(k) ? structuredClone(data.get(k)) : null),
    setJSON: async (k, v) => (await tick(), void data.set(k, structuredClone(v))),
  };
  const results = await Promise.all(Array.from({ length: 30 }, () => rateLimited(kv, 'login', '198.51.100.1', 8, 900, true)));
  assert.equal(results.filter((limited) => !limited).length, 8);
});

test('نوع الملف المرفوع من محتواه لا من اسمه', () => {
  const bytes = (...parts) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...Buffer.from(p, 'latin1')] : p))).buffer;
  assert.equal(sniff(bytes([0x89], 'PNG\r\n\x1a\n', 'xxxxxxxx'))?.ext, 'png');
  assert.equal(sniff(bytes([0xff, 0xd8, 0xff, 0xe0], 'xxxxxxxxxxxx'))?.family, 'image');
  assert.equal(sniff(bytes('<html><script>alert(1)</script>')), null);
  assert.equal(sniff(bytes('<?php system($_GET[1]); ?>')), null);
  assert.equal(sniff(bytes('<svg onload=alert(1)>xxxx')), null);
});

test('بصمة سكربت الإقلاع واحدة مع CRLF وLF (الثغرة F-01)', () => {
  const lf = '<script>\n  var a = 1;\n</script>';
  assert.deepEqual(inlineScriptHashes(lf.replace(/\n/g, '\r\n')), inlineScriptHashes(lf));
  assert.equal(inlineScriptHashes('<script src="/x.js"></script>').length, 0);
});
