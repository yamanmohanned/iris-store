/**
 * Tests for import-legacy.mjs against a real PostgreSQL (embedded, throw-away) and fixtures that follow the old
 * storage format byte for byte (guarded `<?php … ?>` JSON files). Run: pnpm test:migration
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startPostgres } from '../dev-postgres.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const requireApi = createRequire(join(root, 'apps', 'api', 'package.json'));
const load = (id) => import(pathToFileURL(requireApi.resolve(id)).href);
const { createDb, starterCatalog } = await load('@iris/database');
const { decrypt } = await import(pathToFileURL(join(root, 'apps', 'api', 'dist', 'common', 'crypto.js')).href);

const GUARD = '<?php http_response_code(404); exit; ?>\n';
const SECRET = 'migration-test-secret-0123456789abcdef0123456789';
const PORT = 5000 + Math.floor(Math.random() * 1000) + 40000;
const work = mkdtempSync(join(process.env.E2E_TMP || tmpdir(), 'iris-migration-'));
let pg;
const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
const baseEnv = {
  ...process.env,
  [pathKey]: `${join(root, 'node_modules', '.bin')}${delimiter}${process.env[pathKey] ?? ''}`,
  APP_SECRET: SECRET,
};

const urlFor = (name) => `postgresql://iris:iris-local-only@127.0.0.1:${PORT}/${name}`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function fixture(name, { corruptCatalog = false } = {}) {
  const dir = join(work, name);
  const data = join(dir, 'data');
  const uploads = join(dir, 'uploads');
  mkdirSync(join(uploads, '2026', '11'), { recursive: true });
  mkdirSync(data, { recursive: true });
  writeFileSync(join(uploads, '2026', '11', 'photo-1.png'), PNG);
  writeFileSync(join(uploads, '2026', '11', 'photo-2.png'), Buffer.concat([PNG, Buffer.from([0])]));
  writeFileSync(join(uploads, 'index.html'), '<!-- guard -->');
  const catalog = starterCatalog();
  catalog.products[0] = {
    ...catalog.products[0],
    price: 9900,
    stock: 7,
    image: '/uploads/2026/11/photo-1.png',
    gallery: ['/uploads/2026/11/photo-1.png', '/uploads/2026/11/photo-2.png'],
  };
  catalog.settings = {
    ...catalog.settings,
    shippingFee: 4000,
    freeShippingThreshold: 80000,
    coupons: { WELCOME10: { percent: 10, label: 'ترحيب' } },
  };
  const p0 = catalog.products[0];
  const lines = (qty) => [
    { productId: p0.id, name: p0.shortName, sku: p0.sku ?? '', image: p0.image, qty, price: 9900, options: { metal: 'ذهبي' } },
  ];
  const order = (id, status, qty, phone, extra = {}) => ({
    id,
    createdAt: `2026-11-0${id - 1050}T10:00:00+00:00`,
    ...(status !== 'pending' ? { updatedAt: '2026-11-09T12:00:00+00:00' } : {}),
    status,
    customer: { name: `زبون ${id}`, phone, ...(extra.email ? { email: extra.email } : {}) },
    delivery: {
      governorate: 'بغداد (العاصمة)',
      district: 'الكرادة',
      neighborhood: 'محلة 905',
      landmark: 'قرب مدرسة',
      notes: extra.notes ?? '',
    },
    payment: 'cod',
    lines: lines(qty),
    subtotal: 9900 * qty,
    discount: 0,
    shipping: 4000,
    total: 9900 * qty + 4000,
  });
  const orders = {
    next: 1060,
    orders: [
      order(1055, 'pending', 1, '07701234567', { email: 'a@example.test' }),
      order(1054, 'delivered', 2, '+9647701234567'),
      order(1053, 'cancelled', 1, '07811112222', { notes: 'ملاحظة' }),
    ],
  };
  orders.orders[2].lines.push({ productId: 'deleted-product', name: 'قطعة محذوفة', sku: '', image: '', qty: 1, price: 500 });
  orders.orders[2].subtotal += 500;
  orders.orders[2].total += 500;
  const users = {
    users: [
      {
        id: 'u1',
        username: 'Sara',
        name: 'سارة',
        title: 'موظفة طلبات',
        active: true,
        hash: '$2y$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ012',
        ver: 3,
        permissions: { orders: 'edit', products: 'view', categories: 'none', settings: 'none' },
      },
      { id: 'u2', username: 'x', name: 'قصير', permissions: {} },
    ],
  };
  const instagram = {
    token: 'IGQWRPtesttokentesttokentesttokentesttokentesttoken1234567890',
    userId: '178',
    username: 'iris_store',
    accountType: 'BUSINESS',
    connectedAt: '2026-10-01T00:00:00+00:00',
    refreshedAt: '2026-11-01T00:00:00+00:00',
    expiresAt: '2026-12-30T00:00:00+00:00',
  };
  const write = (key, value) =>
    writeFileSync(join(data, `${key}.php`), GUARD + (typeof value === 'string' ? value : JSON.stringify(value, null, 2)));
  write('catalog', corruptCatalog ? '{ "categories": [ ' : catalog);
  write('orders', orders);
  write('users', users);
  write('instagram', instagram);
  write('ratelimit', { 'login:1.2.3.4': { n: 3 } });
  return { dir, data, uploads, catalog, orders };
}

function run(db, fx, extra = [], env = {}) {
  const r = spawnSync(
    process.execPath,
    [
      join(root, 'scripts', 'migration', 'import-legacy.mjs'),
      '--source',
      fx.data,
      '--uploads',
      fx.uploads,
      '--backup-dir',
      join(fx.dir, 'backup'),
      ...extra,
    ],
    {
      cwd: root,
      env: { ...baseEnv, DATABASE_URL: urlFor(db), UPLOAD_DIR: join(fx.dir, 'new-uploads'), ...env },
      encoding: 'utf8',
    },
  );
  return { code: r.status, out: `${r.stdout}\n${r.stderr}` };
}

const dbs = {};
before(async () => {
  pg = await startPostgres({ dir: join(work, 'pg'), port: PORT, databases: ['t_import', 't_corrupt', 't_conflict'], persistent: false });
  for (const name of ['t_import', 't_corrupt', 't_conflict']) {
    const r = spawnSync(process.execPath, [join(root, 'node_modules', 'prisma', 'build', 'index.js'), 'migrate', 'deploy'], {
      cwd: root,
      env: { ...baseEnv, DATABASE_URL: urlFor(name) },
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    dbs[name] = createDb(urlFor(name), { max: 2 });
  }
  // the server seeds the starter catalog on first start; the importer must recognise it as untouched
  const { replaceCatalog } = await load('@iris/database');
  for (const name of Object.keys(dbs)) await dbs[name].$transaction((tx) => replaceCatalog(tx, starterCatalog()));
});

after(async () => {
  for (const db of Object.values(dbs)) await db.$disconnect();
  await pg?.stop();
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
});

describe('legacy import', () => {
  const fx = fixture('main');

  it('dry run reports what it would do and changes nothing', async () => {
    const r = run('t_import', fx, ['--dry-run']);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /DRY RUN/);
    assert.equal(await dbs.t_import.order.count(), 0);
    assert.equal(existsSync(join(fx.dir, 'new-uploads', '2026')), false, 'no files copied in a dry run');
    assert.equal(
      (await dbs.t_import.product.findFirst({ where: { id: fx.catalog.products[0].id } })).price,
      starterCatalog().products[0].price,
    );
  });

  it('imports catalog, orders, staff, Instagram and uploads, and verifies them', async () => {
    const r = run('t_import', fx);
    assert.equal(r.code, 0, r.out);
    const db = dbs.t_import;
    assert.equal(await db.order.count(), 3);
    assert.equal(await db.orderItem.count(), 4);
    const first = fx.catalog.products[0];
    const product = await db.product.findUnique({ where: { id: first.id } });
    assert.equal(product.price, 9900);
    assert.equal(product.stock, 7, 'stock is taken from the old catalog as-is (orders already reserved it)');
    assert.equal((await db.storeSettings.findUnique({ where: { id: 1 } })).shippingFee, 4000);
    assert.equal(await db.coupon.count({ where: { code: 'WELCOME10' } }), 1);
    const o = await db.order.findUnique({ where: { id: 1054 }, include: { items: true, customer: true } });
    assert.equal(o.customerPhone, '07701234567', 'international format is normalised');
    assert.equal(o.status, 'delivered');
    assert.equal(o.total, 9900 * 2 + 4000);
    assert.equal(o.createdAt.toISOString(), '2026-11-04T10:00:00.000Z');
    const cancelled = await db.order.findUnique({ where: { id: 1053 }, include: { items: true } });
    assert.equal(
      cancelled.items.find((i) => i.productRef === 'deleted-product').productId,
      null,
      'line of a deleted product is kept with its name and price',
    );
    assert.equal(await db.customer.count(), 2, 'customers are merged by phone');
    const [{ last_value, is_called }] = await db.$queryRaw`SELECT last_value, is_called FROM orders_id_seq`;
    assert.equal(Number(last_value), 1060);
    assert.equal(is_called, false, 'the next new order gets the number the old store would have used');
    assert.match(r.out, /orders\s+3\/3 match/);
    // uploads
    assert.deepEqual(readFileSync(join(fx.dir, 'new-uploads', '2026', '11', 'photo-1.png')), PNG);
    assert.equal(existsSync(join(fx.dir, 'new-uploads', 'index.html')), false, 'the old guard file is not copied');
    // staff
    const sara = await db.user.findUnique({ where: { username: 'sara' } });
    assert.equal(sara.role, 'staff');
    assert.equal(sara.active, false, 'paused until the owner sets a new password');
    assert.equal(sara.ordersAccess, 'edit');
    assert.equal(sara.productsAccess, 'view');
    assert.ok(sara.passwordHash.startsWith('$argon2id$'));
    assert.equal(await db.user.findUnique({ where: { username: 'x' } }), null, 'invalid username is reported, not imported');
    assert.match(r.out, /warning\s+Staff x:/);
    assert.equal(await db.user.count({ where: { role: 'owner' } }), 0, 'the owner is created through the setup code, never imported');
    // instagram
    const ig = await db.instagramConnection.findUnique({ where: { id: 1 } });
    assert.notEqual(ig.tokenCipher, 'IGQWRPtesttokentesttokentesttokentesttokentesttoken1234567890');
    assert.equal(decrypt(ig.tokenCipher, SECRET, 'instagram-token'), 'IGQWRPtesttokentesttokentesttokentesttokentesttoken1234567890');
    // backup + report
    assert.ok(existsSync(join(fx.dir, 'backup', 'legacy-data', 'orders.php')), 'original files are backed up');
    assert.ok(!existsSync(join(fx.dir, 'backup', 'legacy-data', 'ratelimit.php')));
    assert.ok(existsSync(join(fx.dir, 'backup', 'import-report.json')));
    assert.equal(await db.importRun.count(), 1);
    assert.equal(await db.catalogSnapshot.count({ where: { reason: 'pre-import' } }), 1);
  });

  it('is idempotent: a second run recognises the import and changes nothing', async () => {
    const before = await dbs.t_import.order.count();
    const r = run('t_import', fx);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /already recorded/);
    assert.equal(await dbs.t_import.order.count(), before);
    assert.equal(await dbs.t_import.importRun.count(), 1);
  });

  it('--force again adds no duplicates and never overwrites database records', async () => {
    await dbs.t_import.order.update({ where: { id: 1055 }, data: { status: 'shipped' } });
    const r = run('t_import', fx, ['--force']);
    assert.equal(r.code, 0, r.out);
    assert.equal(await dbs.t_import.order.count(), 3);
    assert.equal((await dbs.t_import.order.findUnique({ where: { id: 1055 } })).status, 'shipped', 'the live record is kept');
    assert.match(r.out, /Order 1055: database has shipped/);
    assert.equal(await dbs.t_import.customer.count(), 2);
    assert.equal(await dbs.t_import.user.count(), 1);
  });

  it('--verify-only compares without changing anything', async () => {
    await dbs.t_import.order.update({ where: { id: 1055 }, data: { status: 'pending' } });
    const r = run('t_import', fx, ['--verify-only']);
    assert.equal(r.code, 0, r.out);
  });

  it('detects tampering: a missing upload file fails verification', async () => {
    rmSync(join(fx.dir, 'new-uploads', '2026', '11', 'photo-2.png'));
    const r = run('t_import', fx, ['--verify-only']);
    assert.equal(r.code, 1);
    assert.match(r.out, /upload 2026\/11\/photo-2\.png missing/);
  });

  it('refuses a corrupt catalog file before touching the database', async () => {
    const bad = fixture('corrupt', { corruptCatalog: true });
    const r = run('t_corrupt', bad);
    assert.equal(r.code, 1);
    assert.match(r.out, /catalog\.php is not valid JSON/);
    assert.equal(await dbs.t_corrupt.order.count(), 0);
    assert.equal(existsSync(join(bad.dir, 'backup')), false);
  });

  it('merges into a store that already has orders instead of replacing it', async () => {
    const other = fixture('conflict');
    const db = dbs.t_conflict;
    const cat = (await db.category.findFirst({ orderBy: { position: 'asc' } })).id;
    const customer = await db.customer.create({ data: { phone: '07999999999', name: 'موجود' } });
    await db.order.create({
      data: {
        id: 1055,
        customerId: customer.id,
        customerName: 'موجود',
        customerPhone: '07999999999',
        governorate: 'x',
        district: 'x',
        landmark: 'x',
        subtotal: 1,
        discount: 0,
        shipping: 0,
        total: 1,
      },
    });
    const productsBefore = await db.product.count();
    const r = run('t_conflict', other);
    assert.equal(r.code, 0, r.out); // order 1055 differs from the old file: reported as a warning, kept
    assert.match(r.out, /catalog\s+merge/);
    assert.match(r.out, /Order 1055: database has pending\/1/);
    assert.equal((await db.order.findUnique({ where: { id: 1055 } })).customerName, 'موجود');
    assert.equal(await db.order.count(), 3);
    assert.ok((await db.product.count()) >= productsBefore, 'merge never deletes products');
    assert.ok(cat);
  });
});
