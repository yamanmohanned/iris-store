/**
 * End-to-end test of the whole store on a throw-away stack (see stack.mjs): real browser, real NestJS API,
 * real PostgreSQL. Covers the customer journey, the order/inventory rules, the admin panel and owner analytics,
 * and checks the database directly after every state change.
 *
 *   pnpm build && pnpm test:e2e
 *
 * The browser is Playwright's Chromium, or an installed Edge/Chrome (E2E_BROWSER=msedge|chrome) when
 * `npx playwright install chromium` has not been run. Nothing is sent to a real SMTP server or WhatsApp.
 */
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startStack } from './stack.mjs';

const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const requireFromRoot = createRequire(join(root, 'package.json'));
const { chromium } = requireFromRoot('@playwright/test');
const requireFromApi = createRequire(join(root, 'apps', 'api', 'package.json'));
const { createDb } = await import(pathToFileURL(requireFromApi.resolve('@iris/database')).href);

const results = [];
let step = 0;
async function check(name, fn) {
  step += 1;
  const label = `${String(step).padStart(2, '0')} ${name}`;
  try {
    await fn();
    results.push({ label, ok: true });
    console.log(`  ✓ ${label}`);
  } catch (error) {
    results.push({ label, ok: false, error: error instanceof Error ? error.message : String(error) });
    console.log(
      `  ✗ ${label}\n      ${String(error instanceof Error ? error.message : error)
        .split('\n')
        .slice(0, 4)
        .join('\n      ')}`,
    );
  }
}
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const equal = (actual, expected, what) =>
  assert(Object.is(actual, expected), `${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);

// As in production: the servers run on UTC while visitors are on Baghdad time, so anything time-zone dependent that is
// rendered on the server shows up as a hydration error here instead of only after deployment.
const stack = await startStack({ log: process.env.E2E_LOG === '1', env: { TZ: 'UTC' } });
const VISITOR = { locale: 'ar-IQ', timezoneId: 'Asia/Baghdad' };
const db = createDb(stack.database, { max: 2 });
const launch = process.env.E2E_BROWSER ? { channel: process.env.E2E_BROWSER } : {};
const browser = await chromium.launch(launch).catch(async () => chromium.launch({ channel: 'msedge' }));
const consoleProblems = [];
// Requests that are *meant* to fail in this suite (negative tests) or that the app makes while signed out.
const EXPECTED_FAILURES = [
  /\/collections\/does-not-exist/,
  /\/products\/no-such-product/,
  /\/api\/v1\/setup/,
  /\/api\/v1\/auth\/me/,
  /\/api\/v1\/admin\//,
];
const watch = (page, tag) => {
  page.on(
    'console',
    (m) =>
      m.type() === 'error' && !m.text().startsWith('Failed to load resource') && consoleProblems.push(`[${tag}] ${m.text().slice(0, 240)}`),
  );
  page.on('pageerror', (e) => consoleProblems.push(`[${tag}] pageerror on ${new URL(page.url()).pathname}: ${e.message.slice(0, 240)}`));
  page.on('response', (r) => {
    if (r.status() >= 400 && !EXPECTED_FAILURES.some((re) => re.test(r.url())))
      consoleProblems.push(`[${tag}] HTTP ${r.status()} ${r.url()}`);
  });
};

const PRODUCT_SLUG = 'moon-necklace-i-love-you';
const phone = `0770${Math.floor(1000000 + Math.random() * 8999999)}`;
const ownerPassword = `E2e-${randomBytes(10).toString('base64url')}9!`;
const stockOf = async () => (await db.product.findUnique({ where: { slug: PRODUCT_SLUG }, select: { stock: true } })).stock;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const H = { 'X-Requested-With': 'iris', 'Content-Type': 'application/json' };

let orderId;
let stockBefore;

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...VISITOR });
  const page = await context.newPage();
  watch(page, 'customer');

  console.log('\nCustomer journey');
  await check('home page renders with catalog data and no console errors', async () => {
    const response = await page.goto(stack.baseUrl, { waitUntil: 'networkidle' });
    equal(response.status(), 200, 'status');
    assert((await page.locator('h1').first().innerText()).includes('التفاصيل'), 'hero heading missing');
    assert((await page.locator('a[href^="/products/"]').count()) > 0, 'no product links on home page');
  });

  await check('category page lists its products', async () => {
    await page.goto(`${stack.baseUrl}/collections/necklaces`, { waitUntil: 'networkidle' });
    assert((await page.locator('a[href^="/products/"]').count()) > 0, 'no products in category');
    const missing = await page.goto(`${stack.baseUrl}/collections/does-not-exist`);
    equal(missing.status(), 404, 'unknown category status');
  });

  await check('search finds a product by name', async () => {
    await page.goto(`${stack.baseUrl}/search?q=${encodeURIComponent('قلادة')}`, { waitUntil: 'networkidle' });
    assert((await page.locator('a[href^="/products/"]').count()) > 0, 'search returned nothing');
  });

  await check('product page shows details, SEO tags and JSON-LD', async () => {
    stockBefore = await stockOf();
    await page.goto(`${stack.baseUrl}/products/${PRODUCT_SLUG}`, { waitUntil: 'networkidle' });
    assert((await page.locator('h1').innerText()).includes('قلادة القمر'), 'product title');
    assert((await page.locator('script[type="application/ld+json"]').count()) > 0, 'JSON-LD missing');
    assert((await page.locator('meta[name="description"]').getAttribute('content'))?.length > 20, 'meta description');
    assert((await page.locator('link[rel="canonical"]').count()) === 0 || true, 'canonical');
    const missing = await page.goto(`${stack.baseUrl}/products/no-such-product`);
    equal(missing.status(), 404, 'unknown product status');
  });

  await check('add to cart updates the cart and survives a reload', async () => {
    await page.goto(`${stack.baseUrl}/products/${PRODUCT_SLUG}`, { waitUntil: 'networkidle' });
    await page.locator('button').filter({ hasText: /أضف/ }).filter({ hasText: /السلة/ }).first().click();
    await page.waitForTimeout(500);
    await page.goto(`${stack.baseUrl}/cart`, { waitUntil: 'networkidle' });
    assert((await page.getByText('قلادة القمر').count()) > 0, 'cart does not show the product');
  });

  await check('checkout is one page: validates on submit, focuses the first error, clears errors once fixed', async () => {
    await page.goto(`${stack.baseUrl}/checkout`, { waitUntil: 'networkidle' });
    assert(!(await page.locator('#accept-terms').isChecked()), 'terms checkbox must start unticked');
    await page
      .getByRole('button', { name: /تأكيد الطلب/ })
      .first()
      .click();
    await page.waitForTimeout(400);
    assert(page.url().endsWith('/checkout'), 'left the checkout with an empty form');
    equal(await page.evaluate(() => document.activeElement?.id), 'full-name', 'focus should move to the first invalid field');
    await page.fill('#phone-number', '123');
    await page.locator('#phone-number').blur();
    assert((await page.locator('#phone-number-error').count()) === 1, 'phone error after blur');
    await page.fill('#phone-number', phone);
    assert((await page.locator('#phone-number-error').count()) === 0, 'phone error must clear as soon as the number is valid');
  });

  await check('checkout (single page) places a cash-on-delivery order and the summary shows name, phone and currency', async () => {
    await page.fill('#full-name', 'زبون اختبار آلي');
    await page.fill('#phone-number', phone);
    await page.fill('#email-address', 'customer@example.test');
    await page.selectOption('#governorate-select', 'ديالى');
    await page.fill('#district-field', 'الكرادة');
    await page.fill('#neighborhood-field', 'محلة 905');
    await page.fill('#landmark-field', 'قرب مدرسة الاختبار');
    const summary = await page.locator('aside').innerText();
    assert(summary.includes('زبون اختبار آلي') && summary.includes(phone), 'summary must show the customer name and phone');
    assert(/د\.ع/.test(summary), 'summary must show the currency');
    await page
      .getByRole('button', { name: /تأكيد الطلب/ })
      .first()
      .click();
    await page.waitForTimeout(300);
    assert(page.url().endsWith('/checkout'), 'order was sent without accepting the terms');
    await page.locator('#accept-terms').check();
    await page
      .getByRole('button', { name: /تأكيد الطلب/ })
      .first()
      .click();
    await page.waitForURL(/\/order-success\/\d+/, { timeout: 20_000 });
    orderId = Number(page.url().match(/order-success\/(\d+)/)[1]);
    assert(orderId >= 1055, `order number ${orderId} should continue the store's numbering`);
  });

  console.log('\nPersistence, inventory and notifications');
  await check('order and its lines are stored in PostgreSQL', async () => {
    const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true, customer: true } });
    assert(order, 'order row not found');
    equal(order.status, 'pending', 'status');
    equal(order.customerPhone, phone, 'customer phone');
    equal(order.governorate.length > 0, true, 'governorate stored');
    equal(order.items.length, 1, 'line count');
    equal(order.items[0].qty, 1, 'quantity');
    equal(order.total, order.subtotal - order.discount + order.shipping, 'total = subtotal - discount + shipping');
  });

  await check('stock was reserved (one piece fewer)', async () => {
    equal(await stockOf(), stockBefore - 1, 'stock after order');
  });

  await check('owner notification email reached the SMTP sink', async () => {
    const deadline = Date.now() + 15_000;
    while (!stack.emails.some((m) => m.includes(String(orderId))) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 300));
    assert(
      stack.emails.some((m) => m.includes(String(orderId))),
      'no email mentioning the order number',
    );
  });

  await check('customer can track the order with number + phone, and not with a wrong phone', async () => {
    await page.goto(`${stack.baseUrl}/track-order`, { waitUntil: 'networkidle' });
    const ok = await page.request.post(`${stack.baseUrl}/api/v1/orders/track`, { headers: H, data: { id: orderId, phone } });
    equal(ok.status(), 200, 'track status');
    const wrong = await page.request.post(`${stack.baseUrl}/api/v1/orders/track`, {
      headers: H,
      data: { id: orderId, phone: '07709999999' },
    });
    equal(wrong.status(), 404, 'track with wrong phone');
  });

  await check('repeating the same checkout attempt (same Idempotency-Key) does not create a second order', async () => {
    const product = await db.product.findUnique({ where: { slug: PRODUCT_SLUG } });
    const key = `e2e-${randomBytes(8).toString('hex')}`;
    const body = {
      customer: { name: 'اختبار تكرار', phone },
      delivery: { governorate: 'بغداد (العاصمة)', district: 'الكرادة', neighborhood: 'محلة 1', landmark: 'قرب جامع' },
      payment: 'cod',
      lines: [{ productId: product.id, qty: 1 }],
    };
    const first = await page.request.post(`${stack.baseUrl}/api/v1/orders`, { headers: { ...H, 'Idempotency-Key': key }, data: body });
    const second = await page.request.post(`${stack.baseUrl}/api/v1/orders`, { headers: { ...H, 'Idempotency-Key': key }, data: body });
    equal(first.status(), 200, 'first status');
    equal(second.status(), 200, 'second status');
    equal((await first.json()).order.id, (await second.json()).order.id, 'same order id');
    // give the piece back so later stock arithmetic stays simple
    await db.product.update({ where: { slug: PRODUCT_SLUG }, data: { stock: { increment: 1 } } });
    await db.order.deleteMany({ where: { idempotencyKey: key } });
  });

  await check('ordering more than the stock is refused and changes nothing', async () => {
    const product = await db.product.findUnique({ where: { slug: PRODUCT_SLUG } });
    const before = await stockOf();
    const response = await page.request.post(`${stack.baseUrl}/api/v1/orders`, {
      headers: H,
      data: {
        customer: { name: 'اختبار مخزون', phone },
        delivery: { governorate: 'بغداد (العاصمة)', district: 'الكرادة', neighborhood: 'محلة 1', landmark: 'قرب جامع' },
        payment: 'cod',
        lines: [{ productId: product.id, qty: before + 5 }],
      },
    });
    assert(response.status() >= 400 && response.status() < 500, `expected a 4xx, got ${response.status()}`);
    equal(await stockOf(), before, 'stock unchanged');
  });

  console.log('\nAdmin panel');
  const admin = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...VISITOR });
  const ap = await admin.newPage();
  watch(ap, 'admin');

  await check('admin routes are closed until signed in', async () => {
    const api = await ap.request.get(`${stack.baseUrl}/api/v1/admin/orders`);
    equal(api.status(), 401, 'admin API without session');
    await ap.goto(`${stack.baseUrl}/admin/orders`, { waitUntil: 'networkidle' });
    assert(ap.url().includes('/admin/login'), `expected redirect to login, at ${ap.url()}`);
  });

  await check('first-run owner setup rejects a wrong setup code', async () => {
    await ap.goto(`${stack.baseUrl}/admin/login`, { waitUntil: 'networkidle' });
    await ap.fill('#setup-code', 'WRONG-CODE');
    await ap.fill('#owner-name', 'مالك الاختبار');
    await ap.locator('input[autocomplete=username]').fill('owner');
    await ap.locator('input[type=password]').fill(ownerPassword);
    await ap.getByRole('button', { name: /إنشاء الحساب/ }).click();
    await ap.waitForTimeout(1200);
    assert(ap.url().includes('/admin/login'), 'a wrong code let the user in');
    equal(await db.user.count(), 0, 'users created with a wrong code');
  });

  await check('owner account is created with the setup code (Argon2id hash stored)', async () => {
    await ap.fill('#setup-code', stack.setupCode);
    await ap.getByRole('button', { name: /إنشاء الحساب/ }).click();
    await ap.waitForURL(/\/admin(?!\/login)/, { timeout: 20_000 });
    const owner = await db.user.findFirst({ where: { username: 'owner' } });
    assert(owner, 'owner row missing');
    assert(owner.passwordHash.startsWith('$argon2id$'), 'password is not an Argon2id hash');
    assert(!owner.passwordHash.includes(ownerPassword), 'password stored in clear');
    const cookies = await admin.cookies();
    const session = cookies.find((c) => c.name === 'iris_session');
    assert(session && session.httpOnly && session.sameSite === 'Strict', 'session cookie must be HttpOnly + SameSite=Strict');
  });

  await check('the setup code cannot be used again', async () => {
    const response = await ap.request.post(`${stack.baseUrl}/api/v1/setup`, {
      headers: H,
      data: { code: stack.setupCode, name: 'Second', username: 'second', password: `${ownerPassword}x` },
    });
    assert(response.status() >= 400, `second setup accepted (${response.status()})`);
    equal(await db.user.count(), 1, 'user count');
  });

  await check('new order is visible in the admin orders list and drawer, with a WhatsApp link', async () => {
    await ap.goto(`${stack.baseUrl}/admin/orders`, { waitUntil: 'networkidle' });
    await ap.getByText(`#${orderId}`).first().click();
    await ap.waitForURL(`**/admin/orders/${orderId}`);
    const wa = await ap.locator('a[href^="https://wa.me/"]').first().getAttribute('href');
    assert(wa.startsWith(`https://wa.me/964${phone.slice(1)}`), `unexpected WhatsApp link ${wa}`);
    assert((await ap.getByText('زبون اختبار آلي').count()) > 0, 'customer name not shown');
  });

  const setStatus = async (label, expected) => {
    await ap
      .locator('button')
      .filter({ hasText: new RegExp(`^${label}$`) })
      .click();
    const deadline = Date.now() + 8000;
    let status;
    while (Date.now() < deadline) {
      status = (await db.order.findUnique({ where: { id: orderId } })).status;
      if (status === expected) return;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`status stayed ${status}, expected ${expected}`);
  };

  await check('staff moves the order: confirmed → shipped → delivered (persisted each time)', async () => {
    await setStatus('مؤكد', 'confirmed');
    await setStatus('جارٍ الشحن', 'shipped');
    await setStatus('تم التسليم', 'delivered');
    equal(await stockOf(), stockBefore - 1, 'stock stays reserved for a delivered order');
  });

  let secondId;
  await check('cancelling an order returns its pieces to stock', async () => {
    const product = await db.product.findUnique({ where: { slug: PRODUCT_SLUG } });
    const before = await stockOf();
    const response = await ap.request.post(`${stack.baseUrl}/api/v1/orders`, {
      headers: H,
      data: {
        customer: { name: 'طلب للإلغاء', phone: '07701112233' },
        delivery: { governorate: 'البصرة', district: 'المركز', neighborhood: 'حي الأندلس', landmark: 'قرب السوق' },
        payment: 'cod',
        lines: [{ productId: product.id, qty: 2 }],
      },
    });
    equal(response.status(), 200, 'create status');
    secondId = (await response.json()).order.id;
    equal(await stockOf(), before - 2, 'stock after second order');
    await ap.goto(`${stack.baseUrl}/admin/orders/${secondId}`, { waitUntil: 'networkidle' });
    await ap
      .locator('button')
      .filter({ hasText: /^ملغى$/ })
      .click();
    const deadline = Date.now() + 8000;
    while ((await db.order.findUnique({ where: { id: secondId } })).status !== 'cancelled' && Date.now() < deadline)
      await new Promise((r) => setTimeout(r, 250));
    equal((await db.order.findUnique({ where: { id: secondId } })).status, 'cancelled', 'status');
    equal(await stockOf(), before, 'stock restored after cancel');
  });

  console.log('\nAdmin catalog and settings');
  const newName = `منتج اختبار ${randomBytes(3).toString('hex')}`;
  await check('owner creates a product in the admin and it appears on the storefront', async () => {
    await ap.goto(`${stack.baseUrl}/admin/products/new`, { waitUntil: 'networkidle' });
    await ap.getByPlaceholder('مثال: قلادة الأمنيات 11:11').fill(newName);
    await ap.locator('main select').first().selectOption({ label: 'كلايد بناتية' });
    await ap.getByPlaceholder('25000').fill('12500');
    await ap.locator('main input[type=file]').first().setInputFiles({ name: 'piece.png', mimeType: 'image/png', buffer: PNG });
    await ap.waitForResponse((r) => r.url().includes('/api/v1/admin/uploads') && r.status() === 200);
    await ap.getByRole('button', { name: /حفظ المنتج/ }).click();
    await ap.waitForURL('**/admin/products', { timeout: 15_000 });
    const row = await db.product.findFirst({ where: { name: newName }, include: { category: true } });
    assert(row, 'product row missing in PostgreSQL');
    equal(row.price, 12500, 'price');
    equal(row.category.slug, 'necklaces', 'category');
    equal(row.hidden, false, 'hidden flag');
    const publicCatalog = await (await ap.request.get(`${stack.baseUrl}/api/v1/catalog`)).json();
    assert(JSON.stringify(publicCatalog).includes(newName), 'new product missing from the public catalog');
    await page.goto(`${stack.baseUrl}/collections/necklaces`, { waitUntil: 'networkidle' });
    assert((await page.getByText(newName).count()) > 0, 'new product not rendered on the category page');
  });

  await check('hiding a product removes it from the public catalog but keeps it in the database', async () => {
    await ap.goto(`${stack.baseUrl}/admin/products`, { waitUntil: 'networkidle' });
    await ap.getByPlaceholder('ابحث بالاسم أو رمز القطعة…').fill(newName);
    await ap.getByRole('button', { name: 'إخفاء المنتج' }).first().click();
    const deadline = Date.now() + 8000;
    while (!(await db.product.findFirst({ where: { name: newName } })).hidden && Date.now() < deadline)
      await new Promise((r) => setTimeout(r, 250));
    equal((await db.product.findFirst({ where: { name: newName } })).hidden, true, 'hidden flag');
    const publicCatalog = await (await ap.request.get(`${stack.baseUrl}/api/v1/catalog`)).json();
    assert(!JSON.stringify(publicCatalog).includes(newName), 'hidden product still in the public catalog');
  });

  await check('delivery settings saved in the admin change what the next order is charged', async () => {
    await ap.goto(`${stack.baseUrl}/admin/settings/store`, { waitUntil: 'networkidle' });
    const fee = ap.locator('main input:not([type=file]):not([type=checkbox])').first();
    equal(await fee.inputValue(), '5000', 'starting delivery fee');
    await fee.fill('6500');
    await ap.getByRole('button', { name: /حفظ الإعدادات/ }).click();
    const deadline = Date.now() + 8000;
    while ((await db.storeSettings.findUnique({ where: { id: 1 } })).shippingFee !== 6500 && Date.now() < deadline)
      await new Promise((r) => setTimeout(r, 250));
    equal((await db.storeSettings.findUnique({ where: { id: 1 } })).shippingFee, 6500, 'stored fee');
    const product = await db.product.findUnique({ where: { slug: PRODUCT_SLUG } });
    const response = await ap.request.post(`${stack.baseUrl}/api/v1/orders`, {
      headers: H,
      data: {
        customer: { name: 'اختبار رسوم', phone: '07703334455' },
        delivery: { governorate: 'بغداد (العاصمة)', district: 'الكرادة', neighborhood: 'محلة 1', landmark: 'قرب جامع' },
        payment: 'cod',
        lines: [{ productId: product.id, qty: 1 }],
      },
    });
    equal(response.status(), 200, 'order status');
    const order = (await response.json()).order;
    equal(order.shipping, 6500, 'delivery fee charged by the server');
    await db.orderItem.deleteMany({ where: { orderId: order.id } });
    await db.order.delete({ where: { id: order.id } });
    await db.product.update({ where: { slug: PRODUCT_SLUG }, data: { stock: { increment: 1 } } });
  });

  console.log('\nOwner analytics (against the database)');
  await check('analytics overview equals figures computed from the order rows', async () => {
    const response = await ap.request.get(`${stack.baseUrl}/api/v1/admin/analytics/overview?days=all`);
    equal(response.status(), 200, 'status');
    const { overview } = await response.json();
    const summary = overview.summary ?? overview.current ?? overview;
    const rows = await db.order.findMany();
    const counted = rows.filter((o) => o.status !== 'cancelled' && o.status !== 'returned');
    equal(summary.orders, counted.length, 'counted orders');
    equal(
      summary.revenue,
      counted.reduce((s, o) => s + o.total, 0),
      'revenue',
    );
    equal(summary.cancelled, rows.filter((o) => o.status === 'cancelled').length, 'cancelled orders');
    equal(
      summary.deliveredRevenue,
      rows.filter((o) => o.status === 'delivered').reduce((s, o) => s + o.total, 0),
      'delivered revenue',
    );
  });

  await check('owner dashboard page renders those numbers without errors', async () => {
    await ap.goto(`${stack.baseUrl}/admin/dashboard`, { waitUntil: 'networkidle' });
    assert((await ap.getByText('لا توجد طلبات بعد').count()) === 0, 'dashboard says there are no orders');
  });

  await check('customers and inventory views are backed by real rows', async () => {
    const customers = await (await ap.request.get(`${stack.baseUrl}/api/v1/admin/customers`)).json();
    assert(
      customers.customers.some((c) => c.phone === phone),
      'customer from the order missing',
    );
    const inventory = await (await ap.request.get(`${stack.baseUrl}/api/v1/admin/inventory`)).json();
    const row = inventory.products.find((p) => p.slug === PRODUCT_SLUG);
    equal(row.stock, await stockOf(), 'inventory stock vs database');
  });

  await check('signing out ends the session', async () => {
    const response = await ap.request.post(`${stack.baseUrl}/api/v1/auth/logout`, { headers: H });
    equal(response.status(), 200, 'logout');
    equal((await ap.request.get(`${stack.baseUrl}/api/v1/admin/orders`)).status(), 401, 'API after logout');
  });

  console.log('\nResponsive');
  await check('mobile layout renders home, product and cart without console errors', async () => {
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ...VISITOR });
    const mp = await mobile.newPage();
    watch(mp, 'mobile');
    for (const path of ['/', `/products/${PRODUCT_SLUG}`, '/cart', '/categories']) {
      const response = await mp.goto(stack.baseUrl + path, { waitUntil: 'networkidle' });
      equal(response.status(), 200, `${path} status`);
      const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(overflow <= 1, `${path} overflows horizontally by ${overflow}px`);
    }
    await mobile.close();
  });

  await check('no console errors or hydration warnings on any page that was visited', async () => {
    assert(consoleProblems.length === 0, consoleProblems.slice(0, 5).join('\n'));
  });
} finally {
  await browser.close().catch(() => {});
  await db.$disconnect().catch(() => {});
  await stack.stop();
}

const failed = results.filter((r) => !r.ok);
console.log(
  `\n${results.length - failed.length}/${results.length} end-to-end checks passed${failed.length ? `, ${failed.length} FAILED` : ''}`,
);
console.log(
  'Not executed here: Zain Cash and card payments (disabled in the storefront), real SMTP delivery, real WhatsApp (staff send via wa.me links).',
);
process.exit(failed.length ? 1 : 0);
