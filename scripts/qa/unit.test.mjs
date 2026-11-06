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

test('تحليلات المالك تُحسب من الطلبات الفعلية فقط ولا تُحتسب الملغاة والمرجعة', async () => {
  const a = await import('../../src/lib/analytics.ts');
  const now = new Date(2026, 10, 6, 15, 0); // 6 تشرين الثاني 2026
  const at = (daysAgo, h = 10) => new Date(2026, 10, 6 - daysAgo, h).toISOString();
  const order = (id, daysAgo, status, lines, extra = {}) => {
    const subtotal = lines.reduce((n, l) => n + l.price * l.qty, 0);
    const discount = extra.discount ?? 0;
    const shipping = extra.shipping ?? 5000;
    return {
      id, createdAt: at(daysAgo), status, customer: { name: extra.name ?? 'س', phone: extra.phone ?? '0770' + id },
      delivery: { governorate: extra.gov ?? 'بغداد' }, payment: 'cod',
      lines: lines.map((l) => ({ productId: l.id, name: l.id, qty: l.qty, price: l.price })),
      subtotal, discount, shipping, total: subtotal - discount + shipping, couponCode: extra.code,
    };
  };
  const orders = [
    order(1, 0, 'delivered', [{ id: 'a', qty: 2, price: 8000 }]), // 16000 + 5000 = 21000
    order(2, 1, 'pending', [{ id: 'a', qty: 1, price: 8000 }, { id: 'b', qty: 1, price: 6000 }], { discount: 1400, code: 'X10' }), // 14000-1400+5000 = 17600
    order(3, 2, 'cancelled', [{ id: 'b', qty: 3, price: 6000 }]),
    order(4, 40, 'delivered', [{ id: 'b', qty: 1, price: 6000 }], { phone: '07700001' }), // خارج آخر 30 يوماً
    order(5, 3, 'returned', [{ id: 'a', qty: 1, price: 8000 }], { gov: 'البصرة' }),
  ];
  const all = a.summarize(orders);
  assert.equal(all.all, 5);
  assert.equal(all.orders, 3); // الملغى والمرجع خارج المبيعات
  assert.equal(all.revenue, 21000 + 17600 + 11000);
  assert.equal(all.discounts, 1400);
  assert.equal(all.pieces, 2 + 2 + 1);
  assert.equal(all.cancelled, 1);
  assert.equal(all.returned, 1);
  assert.equal(all.deliveredRevenue, 21000 + 11000);
  assert.ok(Math.abs(all.returnRate - 1 / 3) < 1e-9); // 1 مرجع من 3 (2 مسلّمة + 1 مرجعة)
  assert.equal(a.summarize([]).avgOrder, 0);

  const p30 = a.periodOf(30, now);
  const in30 = a.inPeriod(orders, p30);
  assert.equal(in30.length, 4);
  const prev = a.inPeriod(orders, a.previousPeriod(p30));
  assert.deepEqual(prev.map((o) => o.id), [4]);
  assert.equal(a.previousPeriod(a.periodOf(null, now)), null);
  assert.equal(a.change(10, 0), null);
  assert.equal(a.change(15, 10), 0.5);

  const series = a.dailySeries(orders, 7, now);
  assert.equal(series.length, 7);
  assert.equal(series.at(-1).revenue, 21000); // اليوم
  assert.equal(series.at(-2).orders, 1); // أمس
  assert.equal(series.reduce((n, d) => n + d.revenue, 0), 21000 + 17600); // الملغى والمرجع خارج الرسم

  const top = a.topProducts(orders);
  assert.deepEqual(top.map((r) => [r.key, r.qty]), [['a', 3], ['b', 2]]);
  const cats = a.byCategory(orders, [{ id: 'a', category: 'c1', name: 'a', shortName: 'a', price: 1, stock: 1 }], [{ slug: 'c1', name: 'القلائد' }]);
  assert.deepEqual(cats.map((r) => r.label).sort(), ['القلائد', 'منتجات محذوفة'].sort());
  assert.deepEqual(a.couponUsage(orders), [{ code: 'X10', orders: 1, discount: 1400 }]);
  assert.equal(a.groupBy(orders, (o) => o.delivery.governorate)[0].label, 'بغداد');

  const cust = a.customersFrom(orders);
  assert.equal(cust.length, 5);
  assert.equal(cust[0].spent, 21000);

  const st = a.stockSummary([
    { id: 'a', name: 'a', shortName: 'a', category: 'c', price: 1000, stock: 0 },
    { id: 'b', name: 'b', shortName: 'b', category: 'c', price: 2000, stock: 2, hidden: true },
    { id: 'c', name: 'c', shortName: 'c', category: 'c', price: 500, stock: 10 },
  ]);
  assert.deepEqual([st.out, st.low, st.hidden, st.visible, st.pieces, st.valueAtPrice], [1, 1, 1, 2, 12, 9000]);
});

test('حزمة الاستضافة: ZIP بصلاحيات 644/755 ومسارات نسبية، وحزمة التحديث بلا config.php', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { listZip, readZipEntry, writeZip } = await import('../deploy/zip.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-zip-'));
  try {
    fs.mkdirSync(path.join(dir, 'api/data'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.htaccess'), 'Options -Indexes\n');
    fs.writeFileSync(path.join(dir, 'api/config.php'), '<?php return array("admin_password" => "CHANGE-ME");\n'.repeat(20));
    fs.writeFileSync(path.join(dir, 'api/data/catalog.seed.json'), '{"é":"عربي"}');
    const full = path.join(dir, 'full.zip');
    const update = path.join(dir, 'update.zip');
    writeZip(full, dir, { exclude: ['full.zip', 'update.zip'] });
    writeZip(update, dir, { exclude: ['full.zip', 'update.zip', 'api/config.php'] });
    const names = listZip(full).map((e) => e.name);
    assert.deepEqual(names, ['.htaccess', 'api/', 'api/config.php', 'api/data/', 'api/data/catalog.seed.json']);
    assert.ok(!listZip(update).some((e) => e.name === 'api/config.php'), 'حزمة التحديث لا تحمل config.php');
    for (const e of listZip(full)) assert.equal(e.mode, e.name.endsWith('/') ? 0o040755 : 0o100644, `صلاحيات ${e.name}`);
    assert.equal(readZipEntry(full, 'api/data/catalog.seed.json').toString('utf8'), '{"é":"عربي"}');
    assert.match(readZipEntry(full, 'api/config.php').toString('utf8'), /CHANGE-ME/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('فحص الحزمة يكشف بيانات التشغيل وكلمات المرور الحقيقية والأسرار', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { verifyPackage } = await import('../deploy/verify-package.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-pkg-'));
  try {
    const put = (rel, text) => {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), text);
    };
    // قيم وهمية تُركَّب هنا كي لا يحسبها فحص الأسرار في CI أسراراً حقيقية
    const fakePassword = ['Hunter2', 'real', 'pass'].join('-');
    const fakeAwsKey = 'AKIA' + 'ABCDEFGHIJKLMNOP';
    put('api/config.php', `<?php\nif (!defined('IRIS_API')) exit;\nreturn array('admin_password' => '${fakePassword}', 'notify_email' => 'owner@example.com');\n`);
    put('api/data/orders.php', '<?php exit; ?>{"orders":[{"customer":{"phone":"07701234567"}}]}');
    put('uploads/2026/11/ab.jpg', 'x');
    put('assets/app.js', `const t = "${fakeAwsKey}";`);
    const problems = verifyPackage({ dir, zip: path.join(dir, 'none.zip'), updateZip: path.join(dir, 'none2.zip') }).join('\n');
    assert.match(problems, /بيانات تشغيل داخل الحزمة: api\/data\/orders\.php/);
    assert.match(problems, /ملف مرفوع داخل الحزمة: uploads\/2026\/11\/ab\.jpg/);
    assert.match(problems, /admin_password ليس 'CHANGE-ME'/);
    assert.match(problems, /notify_email غير فارغ/);
    assert.match(problems, /مفتاح AWS داخل assets\/app\.js/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
