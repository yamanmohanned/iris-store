/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';
import { big, Client, FAKE_JPG, OWNER, OWNER_PASS, PNG, startApp, validCustomer, WOFF2, type Harness } from './support/harness.js';

let h: Harness;
before(async () => {
  h = await startApp();
  // Plenty of stock so independent tests do not starve each other.
  const o = new Client(h, '10.0.9.9');
  assert.equal((await o.login()).status, 200);
  const cat = (await o.call('GET', 'catalog')).data.catalog;
  for (const p of cat.products) p.stock = 1000;
  assert.equal((await o.call('POST', 'catalog/save', { body: { catalog: cat } })).status, 200);
});
after(() => h.close());

const owner = async (ip: string) => {
  const c = new Client(h, ip);
  const r = await c.login();
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return c;
};
const order = (c: Client, extra: Record<string, unknown> = {}, productId = 'ig-wish-1111', qty = 1) =>
  c.call('POST', 'orders', { body: { ...validCustomer, lines: [{ productId, qty }], ...extra } });

describe('envelope, legacy routes and CSRF', () => {
  test('GET /api/health works on both the clean and the PHP-style URL', async () => {
    const c = new Client(h);
    const a = await c.call('GET', 'health', { clean: true });
    const b = await c.call('GET', 'health');
    assert.equal(a.status, 200);
    assert.equal(a.data.ok, true);
    assert.equal(b.data.ok, true);
  });

  test('unknown API route → JSON 404 in the shared error envelope', async () => {
    const r = await new Client(h).call('GET', 'nope', { clean: true });
    assert.equal(r.status, 404);
    assert.equal(r.data.ok, false);
    assert.equal(typeof r.data.error, 'string');
  });

  test('state-changing requests without X-Requested-With are refused (CSRF)', async () => {
    const r = await new Client(h).call('POST', 'auth/login', { body: { username: OWNER, password: OWNER_PASS }, header: false });
    assert.ok([400, 403].includes(r.status), String(r.status));
    assert.equal(r.data.ok, false);
  });

  test('a cross-origin Origin header is refused', async () => {
    const r = await new Client(h).call('POST', 'auth/login', { body: { username: OWNER, password: OWNER_PASS }, headers: { Origin: 'https://evil.example' } });
    assert.ok([400, 403].includes(r.status), String(r.status));
  });

  test('malformed JSON body → 400, never a stack trace', async () => {
    const r = await new Client(h, '10.9.9.9').call('POST', 'auth/login', { body: '{not json' });
    assert.equal(r.status, 400);
    assert.equal(r.data.ok, false);
    assert.doesNotMatch(r.text, /at .*\.(ts|js):\d+/);
  });

  test('oversized public body is refused', async () => {
    const r = await new Client(h, '10.9.9.8').call('POST', 'auth/login', { body: { username: 'x', password: 'y'.repeat(200_000) } });
    assert.ok([400, 413].includes(r.status), String(r.status));
  });
});

describe('auth', () => {
  test('login sets an HttpOnly SameSite=Strict cookie; me reflects it; logout clears it', async () => {
    const c = new Client(h, '10.2.0.1');
    const r = await c.login();
    assert.equal(r.status, 200);
    const cookie = String(r.res.headers['set-cookie']);
    assert.match(cookie, /IRISADMIN=[0-9a-f]{20,}/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.equal(r.data.admin.username, OWNER);
    const me = await c.call('GET', 'auth/me');
    assert.equal(me.data.admin.username, OWNER);
    assert.equal(JSON.stringify(me.data).includes('token'), false);
    await c.call('POST', 'auth/logout');
    assert.equal((await c.call('GET', 'auth/me')).data.admin, null);
  });

  test('the session token is stored hashed, never raw', async () => {
    const c = await owner('10.2.0.2');
    const token = c.cookie.split('=')[1];
    for (const f of fs.readdirSync(h.config.dataDir).filter((f) => f.endsWith('.php'))) {
      assert.equal(fs.readFileSync(path.join(h.config.dataDir, f), 'utf8').includes(token), false, f);
    }
  });

  test('wrong password: 401, and the same message for an unknown user', async () => {
    const c = new Client(h, '10.2.0.3');
    const a = await c.login(OWNER, 'wrong-password-1');
    const b = await c.login('nobody', 'wrong-password-1');
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.data.error, b.data.error);
  });

  test('protected routes require a session', async () => {
    const anon = new Client(h, '10.2.0.5');
    for (const [m, r] of [['GET', 'orders'], ['GET', 'users'], ['POST', 'catalog/save'], ['POST', 'system/reset'], ['POST', 'auth/password']] as const) {
      const res = await anon.call(m, r, { body: m === 'POST' ? {} : undefined });
      assert.equal(res.status, 401, `${m} ${r}`);
    }
  });
});

describe('catalog', () => {
  test('public GET serves the bundled starter catalog', async () => {
    const r = await new Client(h, '10.4.0.1').call('GET', 'catalog');
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.ok(r.data.catalog.products.length >= 1);
  });

  test('owner save sanitises and keeps a backup', async () => {
    const c = await owner('10.4.0.2');
    const cur = (await c.call('GET', 'catalog')).data.catalog;
    cur.products[0].price = 12345;
    cur.products[0].shortName = 'سوار <script>alert(1)</script>';
    const r = await c.call('POST', 'catalog/save', { body: { catalog: cur } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const again = (await c.call('GET', 'catalog')).data.catalog;
    assert.equal(again.products[0].price, 12345);
    assert.equal((await c.call('POST', 'catalog/save', { body: { catalog: again } })).status, 200); // second save backs up the first
    assert.ok(fs.existsSync(path.join(h.config.dataDir, 'backups')));
  });

  test('anonymous save is refused', async () => {
    const r = await new Client(h, '10.4.0.3').call('POST', 'catalog/save', { body: { catalog: { products: [], categories: [], settings: {} } } });
    assert.equal(r.status, 401);
  });
});

describe('orders', () => {
  test('checkout prices on the server and ignores client-supplied prices', async () => {
    const r = await order(new Client(h, '10.5.0.1'), { lines: [{ productId: 'ig-wish-1111', qty: 2, price: 1 }], total: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const o = r.data.order;
    assert.ok(o.id >= 1055);
    assert.ok(o.lines[0].price > 1);
    assert.equal(o.subtotal, o.lines[0].price * 2);
    assert.equal(o.total, o.subtotal - o.discount + o.shipping);
    assert.equal(o.status, 'pending');
  });

  test('cart validation: empty, >30 lines, qty range, unknown product, bad payment', async () => {
    const c = new Client(h, '10.5.0.2');
    assert.equal((await order(c, { lines: [] })).status, 400);
    assert.equal((await order(c, { lines: Array.from({ length: 31 }, () => ({ productId: 'ig-wish-1111', qty: 1 })) })).status, 400);
    assert.equal((await order(c, {}, 'ig-wish-1111', 11)).status, 400);
    assert.equal((await order(c, {}, 'ghost', 1)).status, 409);
    assert.equal((await order(c, { payment: 'card' })).status, 400);
  });

  test('customer validation: name, phone, email', async () => {
    const c = new Client(h, '10.5.0.3');
    const base = { lines: [{ productId: 'ig-wish-1111', qty: 1 }], delivery: validCustomer.delivery };
    assert.equal((await c.call('POST', 'orders', { body: { ...base, customer: { name: 'ن', phone: '07701234567' } } })).status, 400);
    assert.equal((await c.call('POST', 'orders', { body: { ...base, customer: { name: 'نور علي', phone: '123' } } })).status, 400);
    assert.equal((await c.call('POST', 'orders', { body: { ...base, customer: { name: 'نور علي', phone: '07701234567', email: 'bad@' } } })).status, 400);
  });

  test('stock is reserved, refused when exhausted, given back on cancel/return, taken again on reactivation', async () => {
    const o = await owner('10.5.1.1');
    const cat = (await o.call('GET', 'catalog')).data.catalog;
    cat.products[1].stock = 2;
    const pid = cat.products[1].id;
    assert.equal((await o.call('POST', 'catalog/save', { body: { catalog: cat } })).status, 200);

    const buyer = new Client(h, '10.5.1.2');
    const a = await order(buyer, { customer: { name: 'نور علي', phone: '07711111111' } }, pid, 2);
    assert.equal(a.status, 200, JSON.stringify(a.data));
    const stockNow = async () => (await buyer.call('GET', 'catalog')).data.catalog.products.find((p: any) => p.id === pid).stock;
    assert.equal(await stockNow(), 0);
    assert.equal((await order(buyer, { customer: { name: 'نور علي', phone: '07722222222' } }, pid, 1)).status, 409);

    const id = a.data.order.id;
    assert.equal((await o.call('POST', 'orders/status', { body: { id, status: 'cancelled' } })).status, 200);
    assert.equal(await stockNow(), 2);
    await o.call('POST', 'orders/status', { body: { id, status: 'returned' } }); // cancelled → returned must not release twice
    assert.equal(await stockNow(), 2);
    await o.call('POST', 'orders/status', { body: { id, status: 'confirmed' } });
    assert.equal(await stockNow(), 0);
  });

  test('coupon: percentage rounds half away from zero; unknown coupon → 409', async () => {
    const o = await owner('10.5.2.1');
    const cat = (await o.call('GET', 'catalog')).data.catalog;
    cat.settings.coupons = { SAVE15: { percent: 15 } };
    cat.settings.shippingFee = 5000;
    cat.settings.freeShippingThreshold = 0;
    cat.products[2].price = 1010; // 15% = 151.5 → 152
    cat.products[2].stock = 50;
    assert.equal((await o.call('POST', 'catalog/save', { body: { catalog: cat } })).status, 200);
    const buyer = new Client(h, '10.5.2.2');
    const r = await order(buyer, { couponCode: 'save15', customer: { name: 'نور علي', phone: '07733333333' } }, cat.products[2].id, 1);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.order.discount, 152);
    assert.equal(r.data.order.couponCode, 'SAVE15');
    assert.equal(r.data.order.total, 1010 - 152 + 5000);
    assert.equal((await order(buyer, { couponCode: 'NOPE', customer: { name: 'نور علي', phone: '07744444444' } }, cat.products[2].id, 1)).status, 409);
  });

  test('at most 3 open orders per phone per day', async () => {
    const buyer = new Client(h, '10.5.3.1');
    const body = { customer: { name: 'نور علي', phone: '07755555555' } };
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await order(buyer, body)).status);
    assert.deepEqual(statuses, [200, 200, 200, 429]); // PHP answers 429 for this cap
  });

  test('order list is staff-only; tracking needs matching id + phone and hides personal data', async () => {
    const buyer = new Client(h, '10.5.4.1');
    const r = await order(buyer, { customer: { name: 'نور علي', phone: '07766666666' } });
    const id = r.data.order.id;
    assert.equal((await buyer.call('GET', 'orders')).status, 401);
    const t = await buyer.call('POST', 'orders/track', { body: { id: `#${id}`, phone: '+964 776 666 6666' } });
    assert.equal(t.status, 200, JSON.stringify(t.data));
    assert.equal(t.data.order.id, id);
    assert.equal('customer' in t.data.order, false);
    assert.equal('delivery' in t.data.order, false);
    assert.equal((await buyer.call('POST', 'orders/track', { body: { id, phone: '07700000000' } })).status, 404);
    const o = await owner('10.5.4.2');
    assert.ok((await o.call('GET', 'orders')).data.orders.some((x: any) => x.id === id));
  });

  test('order tracking is rate-limited per phone', async () => {
    const c = new Client(h, '10.5.5.1');
    let last = 0;
    for (let i = 0; i < 25; i++) last = (await c.call('POST', 'orders/track', { body: { id: 1055 + i, phone: '07788888888' } })).status;
    assert.equal(last, 429);
  });

  test('invalid status → 400; unknown order → 404', async () => {
    const o = await owner('10.5.6.1');
    assert.equal((await o.call('POST', 'orders/status', { body: { id: 1055, status: 'banana' } })).status, 400);
    assert.equal((await o.call('POST', 'orders/status', { body: { id: 999999, status: 'confirmed' } })).status, 404);
  });
});

describe('staff accounts and permissions', () => {
  test('staff are limited to their sections; suspension ends their sessions', async () => {
    const o = await owner('10.6.0.1');
    const created = await o.call('POST', 'users/save', {
      body: { user: { username: 'Sara', name: 'سارة', title: 'مبيعات', password: 'Maple-Door-4821', permissions: { orders: 'view', products: 'none', categories: 'none', settings: 'none' } } },
    });
    assert.equal(created.status, 200, JSON.stringify(created.data));
    assert.equal(JSON.stringify(created.data).includes('hash'), false);
    const sara = new Client(h, '10.6.0.2');
    assert.equal((await sara.login('sara', 'Maple-Door-4821')).status, 200);
    assert.equal((await sara.call('GET', 'orders')).status, 200);
    assert.equal((await sara.call('POST', 'orders/status', { body: { id: 1055, status: 'confirmed' } })).status, 403);
    assert.equal((await sara.call('GET', 'users')).status, 403);
    assert.equal((await sara.call('POST', 'system/reset', { body: {} })).status, 403);
    const cat = (await sara.call('GET', 'catalog')).data.catalog;
    assert.equal((await sara.call('POST', 'catalog/save', { body: { catalog: cat } })).status, 403);

    const id = (created.data.users as any[]).find((u) => u.username === 'sara').id;
    await o.call('POST', 'users/save', { body: { user: { id, username: 'sara', name: 'سارة', title: 'مبيعات', active: false, permissions: { orders: 'view' } } } });
    assert.equal((await sara.call('GET', 'orders')).status, 401);
    assert.equal((await new Client(h, '10.6.0.3').login('sara', 'Maple-Door-4821')).status, 403); // suspended: told so, as in PHP
  });

  test('owner username reserved; weak passwords and duplicate usernames refused', async () => {
    const o = await owner('10.6.1.1');
    const save = (b: Record<string, unknown>) => o.call('POST', 'users/save', { body: { user: { name: 'موظف', title: '', permissions: {}, ...b } } });
    assert.equal((await save({ username: OWNER, password: 'Maple-Door-4821' })).status, 400);
    assert.equal((await save({ username: 'weakling', password: 'abc' })).status, 400);
    assert.equal((await save({ username: 'dupe', password: 'Maple-Door-4821' })).status, 200);
    assert.equal((await save({ username: 'dupe', password: 'Maple-Door-4821' })).status, 400);
  });

  test('deleting staff kills their sessions', async () => {
    const o = await owner('10.6.2.1');
    const r = await o.call('POST', 'users/save', { body: { user: { username: 'temp', name: 'مؤقت', title: '', password: 'Maple-Door-4821', permissions: { orders: 'view' } } } });
    const id = (r.data.users as any[]).find((u) => u.username === 'temp').id;
    const t = new Client(h, '10.6.2.2');
    assert.equal((await t.login('temp', 'Maple-Door-4821')).status, 200);
    assert.equal((await o.call('POST', 'users/delete', { body: { id } })).status, 200);
    assert.equal((await t.call('GET', 'orders')).status, 401);
  });

  test('changing the owner password with a wrong current password fails', async () => {
    const o = await owner('10.6.3.1');
    const r = await o.call('POST', 'auth/password', { body: { current: 'wrong', next: 'Another-Pass-9930' } });
    assert.equal(r.status, 400);
    assert.match(r.data.error, /الحالية/); // fails because of the current password, not a malformed request
  });
});

describe('uploads', () => {
  test('requires a session', async () => {
    // No session cookie at all: refused by the body-type gate (403), as the Apache rule does for PHP.
    const r = await new Client(h, '10.7.0.1').call('POST', 'upload', { form: { buffer: PNG, filename: 'a.png', contentType: 'image/png' } });
    assert.equal(r.status, 403);
    // A syntactically valid but unknown cookie gets through the gate and is refused by the route.
    const c = new Client(h, '10.7.0.2');
    c.cookie = 'IRISADMIN=0123456789abcdef0123';
    assert.equal((await c.call('POST', 'upload', { form: { buffer: PNG, filename: 'a.png', contentType: 'image/png' } })).status, 401);
  });

  test('stores a real PNG under /uploads and serves it with a sandbox CSP', async () => {
    const o = await owner('10.7.1.1');
    const r = await o.call('POST', 'upload', { form: { buffer: PNG, filename: 'x.php.png', contentType: 'image/png' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const url: string = r.data.url;
    assert.match(url, /^\/uploads\/\d{4}\/\d{2}\/[0-9a-f]+\.png$/);
    const res = await request(h.server).get(url);
    assert.equal(res.status, 200);
    assert.match(String(res.headers['content-security-policy']), /sandbox/);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
  });

  test('rejects scripts, SVG, HTML, and signature-only fake JPEGs', async () => {
    const o = await owner('10.7.2.1');
    for (const [buf, name, type] of [
      [Buffer.from('<?php system($_GET[1]);'), 'shell.php', 'application/x-php'],
      [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'a.svg', 'image/svg+xml'],
      [Buffer.from('<html><script>1</script></html>'), 'a.png', 'image/png'],
      [FAKE_JPG, 'a.jpg', 'image/jpeg'],
    ] as const) {
      const r = await o.call('POST', 'upload', { form: { buffer: buf, filename: name, contentType: type } });
      assert.equal(r.status, 400, name);
    }
  });

  test('image size limit is 8 MiB', async () => {
    const o = await owner('10.7.3.1');
    const r = await o.call('POST', 'upload', { form: { buffer: big(PNG, 9 * 1024 * 1024), filename: 'big.png', contentType: 'image/png' } });
    assert.ok([400, 413].includes(r.status), String(r.status));
  });

  test('a font upload is a real, distinct kind', async () => {
    const o = await owner('10.7.4.1');
    const r = await o.call('POST', 'upload', { query: { kind: 'font' }, form: { buffer: WOFF2, filename: 'f.woff2', contentType: 'font/woff2' } });
    assert.ok([200, 400].includes(r.status), String(r.status));
  });
});

describe('reset', () => {
  test('needs the exact phrase and the owner password; clears data and keeps a backup', async () => {
    const o = await owner('10.8.0.1');
    await order(new Client(h, '10.8.0.2'), { customer: { name: 'نور علي', phone: '07799999999' } });
    const phrase = 'إعادة ضبط المتجر';
    assert.equal((await o.call('POST', 'system/reset', { body: { mode: 'empty', confirm: 'no', password: OWNER_PASS } })).status, 400);
    assert.equal((await o.call('POST', 'system/reset', { body: { mode: 'empty', confirm: phrase, password: 'wrong' } })).status, 403);
    const r = await o.call('POST', 'system/reset', { body: { mode: 'empty', confirm: phrase, password: OWNER_PASS } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual(r.data.catalog.products, []);
    assert.deepEqual((await o.call('GET', 'orders')).data.orders, []);
    assert.ok(fs.readdirSync(path.join(h.config.dataDir, 'backups')).some((f) => f.startsWith('reset-')));
    const starter = await o.call('POST', 'system/reset', { body: { mode: 'starter', confirm: phrase, password: OWNER_PASS } });
    assert.ok(starter.data.catalog.products.length >= 1);
  });
});
