#!/usr/bin/env node
/**
 * One-time import of the previous store's file storage into PostgreSQL.
 *
 *   node scripts/migration/import-legacy.mjs --source <old data dir> [--uploads <old uploads dir>] [options]
 *
 * <old data dir>   the old `api/data` folder (guarded *.php files) or the Node dev server's `.dev-data` (*.json):
 *                  catalog, orders, users, instagram. `auth` and `ratelimit` are deliberately not imported (see MIGRATION-REPORT).
 * <old uploads>    the old `uploads/` folder; copied into UPLOAD_DIR with the same relative paths, so every
 *                  `/uploads/...` URL stored in the catalog keeps working.
 *
 * Options
 *   --dry-run            do everything inside a transaction that is rolled back; copy nothing
 *   --catalog <mode>     auto (default) | replace | merge | skip
 *                        auto = replace when the database only holds the untouched starter content and no orders, else merge
 *   --settings <mode>    legacy | keep  (default: legacy when the catalog is replaced, keep when merged)
 *   --backup-dir <dir>   where the copy of the original files and the report go (default .data/migration-backups/<time>)
 *   --verify-only        only compare the old files with the database (changes nothing)
 *   --force              import again even though an identical import was already recorded
 *
 * Safe to run more than once: orders are matched by number (never overwritten), customers/staff/Instagram by their keys,
 * upload files by checksum, and an import of identical source data is recognised and skipped.
 * Environment: DATABASE_URL, APP_SECRET (encrypts the Instagram token), UPLOAD_DIR — read from the environment or the root .env.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
try {
  process.loadEnvFile(join(root, '.env'));
} catch {
  /* no .env file: the variables come from the environment (containers) */
}
const requireApi = createRequire(join(root, 'apps', 'api', 'package.json'));
const load = (id) => import(pathToFileURL(requireApi.resolve(id)).href);

const { values: opt } = parseArgs({
  options: {
    source: { type: 'string' },
    uploads: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    catalog: { type: 'string', default: 'auto' },
    settings: { type: 'string' },
    'backup-dir': { type: 'string' },
    'verify-only': { type: 'boolean', default: false },
    force: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

if (opt.help || !opt.source) {
  console.log(
    'Usage: node scripts/migration/import-legacy.mjs --source <old data dir> [--uploads <old uploads dir>] [--dry-run] [--catalog auto|replace|merge|skip] [--settings legacy|keep] [--backup-dir <dir>] [--verify-only] [--force]',
  );
  process.exit(opt.help ? 0 : 2);
}
if (!['auto', 'replace', 'merge', 'skip'].includes(opt.catalog)) throw new Error('--catalog must be auto, replace, merge or skip');
if (opt.settings && !['legacy', 'keep'].includes(opt.settings)) throw new Error('--settings must be legacy or keep');
for (const name of ['DATABASE_URL']) if (!process.env[name]) throw new Error(`${name} is not set`);
const needsSecret = !opt['verify-only'];
if (needsSecret && (process.env.APP_SECRET ?? '').length < 32)
  throw new Error('APP_SECRET (at least 32 characters) is required: it encrypts the Instagram token');

const shared = await load('@iris/shared');
const dbPkg = await load('@iris/database');
const argon2 = (await load('argon2')).default;
const { encrypt } = await import(pathToFileURL(join(root, 'apps', 'api', 'dist', 'common', 'crypto.js')).href);
const { cleanCategory, cleanProduct, cleanSettings, cleanPermissions, normalizeIraqiPhone, USERNAME_PATTERN, SECTIONS } = shared;
const { createDb, replaceCatalog, writeSettings, categoryColumns, productColumns, productMediaRows, starterCatalog } = dbPkg;

const sourceDir = resolve(opt.source);
const uploadsSource = opt.uploads ? resolve(opt.uploads) : null;
const uploadDir = resolve(process.env.UPLOAD_DIR || join(root, '.data', 'uploads'));
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = resolve(opt['backup-dir'] || join(root, '.data', 'migration-backups', stamp));
const report = { startedAt: new Date().toISOString(), source: sourceDir, dryRun: opt['dry-run'], warnings: [], problems: [] };
const warn = (msg) => report.warnings.push(msg);

// ───────────────────────── reading the old files ─────────────────────────

const GUARD = /^<\?php[^\n]*\?>\r?\n/;
async function readLegacy(name) {
  for (const ext of ['php', 'json']) {
    const file = join(sourceDir, `${name}.${ext}`);
    if (!existsSync(file)) continue;
    const raw = await readFile(file, 'utf8');
    const text = raw.replace(/^\uFEFF/, '').replace(GUARD, '');
    try {
      return { file, raw: text, value: JSON.parse(text) };
    } catch (error) {
      throw new Error(`${file} is not valid JSON (${error.message}); fix or restore it before importing`);
    }
  }
  return null;
}

if (!existsSync(sourceDir)) throw new Error(`Source folder not found: ${sourceDir}`);
const legacy = {
  catalog: (await readLegacy('catalog')) ?? (await readLegacy('catalog.seed')),
  orders: await readLegacy('orders'),
  users: await readLegacy('users'),
  instagram: await readLegacy('instagram'),
};
const found = Object.entries(legacy)
  .filter(([, v]) => v)
  .map(([k]) => k);
if (!found.length) throw new Error(`No catalog/orders/users/instagram files found in ${sourceDir}`);
report.found = found;

const sha256File = (file) =>
  new Promise((ok, fail) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('data', (c) => hash.update(c))
      .on('error', fail)
      .on('end', () => ok(hash.digest('hex')));
  });

async function listFiles(dir) {
  const out = [];
  const walk = async (d) => {
    for (const entry of await readdir(d, { withFileTypes: true })) {
      const p = join(d, entry.name);
      if (entry.isDirectory()) await walk(p);
      else if (entry.isFile() && !/^(index\.html|\.htaccess|\.gitkeep)$/i.test(entry.name)) out.push(p);
    }
  };
  if (dir && existsSync(dir)) await walk(dir);
  return out.sort();
}

const uploadFiles = [];
for (const file of await listFiles(uploadsSource)) {
  uploadFiles.push({
    file,
    rel: relative(uploadsSource, file).split(sep).join('/'),
    size: (await stat(file)).size,
    sha: await sha256File(file),
  });
}
const digest = createHash('sha256')
  .update(JSON.stringify(found.map((k) => [k, legacy[k].raw])))
  .update(JSON.stringify(uploadFiles.map((f) => [f.rel, f.sha])))
  .digest('hex');
report.digest = digest;

// ───────────────────────── normalising what will be imported ─────────────────────────

const rawCatalog = legacy.catalog?.value;
let catalog = null;
if (rawCatalog) {
  try {
    catalog = {
      categories: (rawCatalog.categories ?? []).map((c, i) => cleanCategory(c, `القسم رقم ${i + 1}`)),
      products: (rawCatalog.products ?? []).map((p, i) => cleanProduct(p, i + 1)),
      settings: cleanSettings(rawCatalog.settings ?? {}),
    };
  } catch (error) {
    throw new Error(
      `The old catalog contains data the new store rejects: ${error.message}. Nothing was imported; fix that entry in ${legacy.catalog.file} and run again.`,
    );
  }
  const slugs = new Set(catalog.categories.map((c) => c.slug));
  const orphan = catalog.products.filter((p) => !slugs.has(p.category));
  if (orphan.length)
    throw new Error(
      `Products refer to missing categories: ${orphan
        .slice(0, 5)
        .map((p) => `${p.id}→${p.category}`)
        .join(', ')}`,
    );
}

const legacyOrders = [...(legacy.orders?.value?.orders ?? [])].sort((a, b) => Number(a.id) - Number(b.id));
const nextLegacyId = Number(legacy.orders?.value?.next ?? 0);
const ORDER_STATUSES = ['pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled', 'returned'];
const PAYMENTS = ['cod', 'zaincash', 'card'];

const when = (value, fallback = null) => {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? d : fallback;
};

function orderData(o) {
  const phone = normalizeIraqiPhone(o.customer?.phone) ?? String(o.customer?.phone ?? '').trim();
  if (!normalizeIraqiPhone(o.customer?.phone))
    warn(`Order ${o.id}: phone "${o.customer?.phone}" is not a valid Iraqi mobile number; kept as written`);
  const lines = Array.isArray(o.lines) ? o.lines : [];
  const subtotal = Number(o.subtotal ?? 0);
  const total = Number(o.total ?? 0);
  if (lines.reduce((s, l) => s + Number(l.price) * Number(l.qty), 0) !== subtotal)
    warn(`Order ${o.id}: subtotal does not equal the sum of its lines (imported as stored)`);
  if (subtotal - Number(o.discount ?? 0) + Number(o.shipping ?? 0) !== total)
    warn(`Order ${o.id}: total does not equal subtotal - discount + shipping (imported as stored)`);
  if (!ORDER_STATUSES.includes(o.status)) throw new Error(`Order ${o.id} has unknown status "${o.status}"`);
  if (!Number.isInteger(Number(o.id)) || Number(o.id) < 1) throw new Error(`Order has invalid number "${o.id}"`);
  const payment = PAYMENTS.includes(o.payment) ? o.payment : 'cod';
  if (payment !== o.payment) warn(`Order ${o.id}: unknown payment "${o.payment}" imported as cash on delivery`);
  const d = o.delivery ?? {};
  return {
    phone,
    row: {
      id: Number(o.id),
      customerName: String(o.customer?.name ?? '').trim() || '—',
      customerPhone: phone,
      customerEmail: o.customer?.email ? String(o.customer.email) : null,
      governorate: String(d.governorate ?? ''),
      district: String(d.district ?? ''),
      neighborhood: String(d.neighborhood ?? ''),
      landmark: String(d.landmark ?? ''),
      details: d.details ? String(d.details) : null,
      notes: d.notes ? String(d.notes) : null,
      payment,
      status: o.status,
      subtotal,
      discount: Number(o.discount ?? 0),
      shipping: Number(o.shipping ?? 0),
      total,
      couponCode: o.couponCode ? String(o.couponCode) : null,
      createdAt: when(o.createdAt, new Date()),
      updatedAt: when(o.updatedAt),
    },
    lines: lines.map((l, position) => ({
      position,
      productRef: String(l.productId ?? ''),
      name: String(l.name ?? ''),
      sku: String(l.sku ?? ''),
      image: String(l.image ?? ''),
      qty: Number(l.qty),
      price: Number(l.price),
      options: l.options && typeof l.options === 'object' ? l.options : null,
    })),
  };
}
const prepared = legacyOrders.map(orderData);

const legacyStaff = (legacy.users?.value?.users ?? []).map((u) => ({
  id: String(u.id),
  username: String(u.username ?? '').toLowerCase(),
  name: String(u.name ?? '').trim() || String(u.username),
  title: String(u.title ?? ''),
  permissions: cleanPermissions(u.permissions),
  createdAt: when(u.createdAt, new Date()),
  wasActive: u.active !== false,
}));

const ig = legacy.instagram?.value;

/** All `/uploads/...` paths mentioned by the old catalog (images, videos, logo, fonts…). */
function referencedUploads(value, out = new Set()) {
  if (typeof value === 'string') {
    const m = value.match(/^\/uploads\/[^?#\s]+/);
    if (m) out.add(decodeURIComponent(m[0].slice('/uploads/'.length)));
  } else if (Array.isArray(value)) value.forEach((v) => referencedUploads(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => referencedUploads(v, out));
  return out;
}

// ───────────────────────── verification (also used after an import) ─────────────────────────

async function verify(db) {
  const problems = [];
  const counts = {};
  if (catalog && opt.catalog !== 'skip') {
    const cats = new Map((await db.category.findMany({ select: { slug: true, name: true } })).map((c) => [c.slug, c]));
    const prods = new Map(
      (await db.product.findMany({ select: { id: true, price: true, stock: true, categoryId: true } })).map((p) => [p.id, p]),
    );
    for (const c of catalog.categories) if (!cats.has(c.slug)) problems.push(`category ${c.slug} missing`);
    for (const p of catalog.products) {
      const row = prods.get(p.id);
      if (!row) problems.push(`product ${p.id} missing`);
      else if (modeUsed !== 'merge' && (row.price !== p.price || row.stock !== p.stock))
        problems.push(`product ${p.id}: price/stock differ (${row.price}/${row.stock} vs ${p.price}/${p.stock})`);
    }
    counts.categories = [catalog.categories.length, catalog.categories.filter((c) => cats.has(c.slug)).length];
    counts.products = [catalog.products.length, catalog.products.filter((p) => prods.has(p.id)).length];
  }
  if (prepared.length) {
    const rows = await db.order.findMany({ where: { id: { in: prepared.map((p) => p.row.id) } }, include: { items: true } });
    const byId = new Map(rows.map((r) => [r.id, r]));
    let same = 0;
    for (const { row, lines } of prepared) {
      if (keptOrders.has(row.id)) {
        same += 1;
        continue;
      }
      const r = byId.get(row.id);
      if (!r) problems.push(`order ${row.id} missing`);
      else if (
        r.total !== row.total ||
        r.status !== row.status ||
        r.customerPhone !== row.customerPhone ||
        r.createdAt.getTime() !== row.createdAt.getTime() ||
        r.items.length !== lines.length ||
        r.items.reduce((s, i) => s + i.qty, 0) !== lines.reduce((s, l) => s + l.qty, 0)
      )
        problems.push(`order ${row.id} differs from the old record`);
      else same += 1;
    }
    counts.orders = [prepared.length, same];
    const sum = (a) => a.reduce((s, x) => s + x, 0);
    counts.orderTotal = [
      sum(prepared.map((p) => p.row.total)),
      sum(rows.filter((r) => prepared.some((p) => p.row.id === r.id && p.row.total === r.total)).map((r) => r.total)),
    ];
  }
  if (legacyStaff.length) {
    const users = new Set((await db.user.findMany({ select: { username: true } })).map((u) => u.username));
    const expected = legacyStaff.filter((s) => USERNAME_PATTERN.test(s.username));
    for (const s of expected) if (!users.has(s.username)) problems.push(`staff ${s.username} missing`);
    counts.staff = [legacyStaff.length, expected.filter((s) => users.has(s.username)).length];
  }
  if (ig) counts.instagram = [1, (await db.instagramConnection.count()) > 0 ? 1 : 0];
  let filesOk = 0;
  for (const f of uploadFiles) {
    if (opt['dry-run']) {
      filesOk += 1;
      continue;
    }
    const target = join(uploadDir, ...f.rel.split('/'));
    if (existsSync(target) && (await sha256File(target)) === f.sha) filesOk += 1;
    else if (!report.uploadConflicts?.includes(f.rel)) problems.push(`upload ${f.rel} missing or different in ${uploadDir}`);
  }
  if (uploadFiles.length) counts.uploads = [uploadFiles.length, filesOk];
  if (catalog) {
    const missing = [...referencedUploads(rawCatalog)].filter((rel) => !existsSync(join(uploadDir, ...rel.split('/'))));
    if (missing.length)
      warn(
        `${missing.length} /uploads/ file(s) referenced by the old catalog are not in ${uploadDir}: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ' …' : ''}`,
      );
    counts.uploadReferencesMissing = missing.length;
  }
  return { problems, counts };
}

// ───────────────────────── the import ─────────────────────────

const db = createDb(process.env.DATABASE_URL, { max: 4 });
let modeUsed = opt.catalog;
/** Orders whose database record differs from the old file and was deliberately kept (not an import failure). */
const keptOrders = new Set();
const DRY = Symbol('dry-run rollback');
const result = {
  orders: { created: 0, existing: 0, conflicts: [] },
  staff: { created: [], existing: [], skipped: [] },
  uploads: { copied: 0, same: 0, conflicts: [], bytes: 0 },
};

try {
  const previous = await db.importRun.findUnique({ where: { digest } });
  if (opt['verify-only'] || (previous && !opt.force)) {
    if (previous)
      console.log(`An import of exactly this data was already recorded on ${previous.createdAt.toISOString()}; nothing to do. Verifying…`);
    const v = await verify(db);
    report.verification = v;
    report.problems.push(...v.problems);
    printAndExit(report.problems.length ? 1 : 0);
  }

  // 1) back up the original files before anything is touched
  if (!opt['dry-run']) {
    await mkdir(join(backupDir, 'legacy-data'), { recursive: true });
    for (const name of await readdir(sourceDir)) {
      const p = join(sourceDir, name);
      if ((await stat(p)).isFile() && /\.(php|json)$/.test(name) && !/^ratelimit\./.test(name))
        await copyFile(p, join(backupDir, 'legacy-data', name));
    }
    report.backupDir = backupDir;
  }

  // 2) upload files (idempotent; existing files are never overwritten)
  for (const f of uploadFiles) {
    const target = join(uploadDir, ...f.rel.split('/'));
    if (existsSync(target)) {
      if ((await sha256File(target)) === f.sha) result.uploads.same += 1;
      else {
        result.uploads.conflicts.push(f.rel);
        warn(`Upload ${f.rel} already exists in ${uploadDir} with different content; kept the existing file`);
      }
      continue;
    }
    if (!opt['dry-run']) {
      await mkdir(dirname(target), { recursive: true });
      await copyFile(f.file, target);
    }
    result.uploads.copied += 1;
    result.uploads.bytes += f.size;
  }
  report.uploadConflicts = result.uploads.conflicts;

  // 3) database, one transaction
  try {
    await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('catalog', 0))`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('legacy-import', 0))`;

        if (catalog && opt.catalog !== 'skip') {
          const dbProducts = await tx.product.findMany({ select: { id: true } });
          const dbOrders = await tx.order.count();
          const starter = new Set(starterCatalog().products.map((p) => p.id));
          const pristine = dbOrders === 0 && dbProducts.every((p) => starter.has(p.id));
          modeUsed = opt.catalog === 'auto' ? (pristine ? 'replace' : 'merge') : opt.catalog;
          const settingsMode = opt.settings ?? (modeUsed === 'replace' ? 'legacy' : 'keep');
          report.catalog = {
            mode: modeUsed,
            settings: settingsMode,
            categories: catalog.categories.length,
            products: catalog.products.length,
          };
          await tx.catalogSnapshot.create({
            data: { reason: 'pre-import', data: JSON.parse(JSON.stringify(await dbPkg.readCatalog(tx))) },
          });
          if (modeUsed === 'replace') {
            await replaceCatalog(tx, catalog);
            if (settingsMode === 'keep') warn('--settings keep was ignored: replacing the catalog also replaces the settings');
          } else {
            const ids = new Map((await tx.category.findMany({ select: { id: true, slug: true } })).map((c) => [c.slug, c.id]));
            let position = (await tx.category.aggregate({ _max: { position: true } }))._max.position ?? -1;
            for (const c of catalog.categories) {
              const columns = categoryColumns(c);
              if (ids.has(c.slug)) await tx.category.update({ where: { slug: c.slug }, data: columns });
              else ids.set(c.slug, (await tx.category.create({ data: { slug: c.slug, ...columns, position: ++position } })).id);
            }
            let pPos = (await tx.product.aggregate({ _max: { position: true } }))._max.position ?? -1;
            for (const p of catalog.products) {
              const exists = await tx.product.findUnique({ where: { id: p.id }, select: { id: true } });
              const data = { categoryId: ids.get(p.category), ...productColumns(p) };
              if (exists) {
                await tx.productMedia.deleteMany({ where: { productId: p.id } });
                await tx.product.update({ where: { id: p.id }, data: { ...data, media: { create: productMediaRows(p) } } });
              } else await tx.product.create({ data: { id: p.id, ...data, position: ++pPos, media: { create: productMediaRows(p) } } });
            }
            if (settingsMode === 'legacy') await writeSettings(tx, catalog.settings);
          }
          if (modeUsed === 'replace' && catalog.settings) report.catalog.settings = 'legacy';
        } else
          report.catalog = {
            mode: 'skipped',
            reason: catalog ? '--catalog skip' : 'the old data has no saved catalog (the starter catalog stays)',
          };

        // orders
        const productIds = new Set((await tx.product.findMany({ select: { id: true } })).map((p) => p.id));
        for (const { phone, row, lines } of prepared) {
          const existing = await tx.order.findUnique({ where: { id: row.id }, include: { items: true } });
          if (existing) {
            result.orders.existing += 1;
            if (existing.total !== row.total || existing.status !== row.status || existing.customerPhone !== row.customerPhone) {
              keptOrders.add(row.id);
              result.orders.conflicts.push(
                `${row.id}: database has ${existing.status}/${existing.total}, old file has ${row.status}/${row.total} — kept the database record`,
              );
            }
            continue;
          }
          const customer = await tx.customer.upsert({
            where: { phone },
            create: { phone, name: row.customerName, email: row.customerEmail },
            update: {},
          });
          await tx.order.create({
            data: {
              ...row,
              customerId: customer.id,
              items: {
                create: lines.map((l) => ({
                  ...l,
                  productId: productIds.has(l.productRef) ? l.productRef : null,
                  options: l.options ?? undefined,
                })),
              },
            },
          });
          result.orders.created += 1;
        }
        if (prepared.length || nextLegacyId) {
          const maxId = (await tx.order.aggregate({ _max: { id: true } }))._max.id ?? 0;
          const next = Math.max(nextLegacyId, maxId + 1, 1055);
          await tx.$executeRaw`SELECT setval(pg_get_serial_sequence('orders', 'id'), ${next}::bigint, false)`;
          report.nextOrderNumber = next;
        }
        report.orders = result.orders;
        if (result.orders.conflicts.length) for (const c of result.orders.conflicts) warn(`Order ${c}`);

        // staff accounts: bcrypt hashes cannot be converted to Argon2id, so they arrive paused with an unusable password
        for (const s of legacyStaff) {
          if (!USERNAME_PATTERN.test(s.username)) {
            result.staff.skipped.push(`${s.username}: not a valid username for the new store (3–32 of a-z 0-9 . _ -)`);
            continue;
          }
          if (await tx.user.findUnique({ where: { username: s.username } })) {
            result.staff.existing.push(s.username);
            continue;
          }
          const unusable = await argon2.hash(randomBytes(32).toString('hex'), { type: argon2.argon2id });
          const level = Object.fromEntries(SECTIONS.map((k) => [`${k}Access`, s.permissions[k]]));
          await tx.user.create({
            data: {
              id: s.id,
              username: s.username,
              name: s.name,
              title: s.title,
              role: 'staff',
              ...level,
              passwordHash: unusable,
              active: false,
              createdAt: s.createdAt,
            },
          });
          result.staff.created.push(s.username);
        }
        report.staff = result.staff;
        if (result.staff.created.length)
          warn(
            `${result.staff.created.length} staff account(s) were imported paused: open "فريق العمل", set a new password for each and activate them (${result.staff.created.join(', ')})`,
          );
        for (const s of result.staff.skipped) warn(`Staff ${s}`);

        // Instagram connection (the token is re-encrypted with this installation's APP_SECRET)
        if (ig?.token && !(await tx.instagramConnection.findUnique({ where: { id: 1 } }))) {
          const now = new Date();
          await tx.instagramConnection.create({
            data: {
              id: 1,
              tokenCipher: encrypt(String(ig.token), process.env.APP_SECRET, 'instagram-token'),
              userId: String(ig.userId ?? ''),
              username: String(ig.username ?? ''),
              accountType: String(ig.accountType ?? ''),
              connectedAt: when(ig.connectedAt, now),
              refreshedAt: when(ig.refreshedAt, now),
              expiresAt: when(ig.expiresAt, new Date(now.getTime() + 60 * 86_400_000)),
            },
          });
          report.instagram = 'imported';
        } else report.instagram = ig?.token ? 'already connected; kept' : 'none in the old data';

        report.uploads = result.uploads;
        const v = await verify(tx);
        report.verification = v;
        if (v.problems.length) throw new Error(`Verification failed, import rolled back:\n  ${v.problems.slice(0, 20).join('\n  ')}`);
        if (opt['dry-run']) throw DRY;
        const record = {
          source: sourceDir,
          digest,
          report: JSON.parse(JSON.stringify({ ...report, finishedAt: new Date().toISOString() })),
        };
        await tx.importRun.upsert({ where: { digest }, create: record, update: { report: record.report } });
      },
      { maxWait: 30_000, timeout: 600_000 },
    );
  } catch (error) {
    if (error !== DRY) throw error;
    report.rolledBack = true;
  }
  if (!opt['dry-run']) {
    const after = await verify(db);
    report.verification = after;
    if (after.problems.length) report.problems.push(...after.problems);
  }
  printAndExit(report.problems.length ? 1 : 0);
} catch (error) {
  report.problems.push(error instanceof Error ? error.message : String(error));
  await finish();
  console.error(`\nFAILED: ${report.problems.at(-1)}`);
  console.error(
    opt['dry-run']
      ? 'Dry run: the database was not changed.'
      : 'The database transaction was rolled back; the original files were not modified.',
  );
  process.exit(1);
}

async function finish() {
  report.finishedAt = new Date().toISOString();
  if (!opt['dry-run'] && !opt['verify-only']) {
    await mkdir(backupDir, { recursive: true });
    await writeFile(join(backupDir, 'import-report.json'), JSON.stringify(report, null, 2));
  }
  await db.$disconnect();
}

async function printAndExit(code) {
  await finish();
  const c = report.verification?.counts ?? {};
  const pair = ([want, got]) => `${got}/${want}`;
  console.log(`\n${opt['dry-run'] ? 'DRY RUN (rolled back) — ' : ''}Legacy import ${code ? 'finished with problems' : 'finished'}`);
  if (report.catalog)
    console.log(
      `  catalog     ${report.catalog.mode}${report.catalog.categories !== undefined ? `: ${report.catalog.categories} categories, ${report.catalog.products} products` : ''}`,
    );
  if (c.categories) console.log(`  verified    categories ${pair(c.categories)}, products ${pair(c.products)}`);
  if (c.orders)
    console.log(
      `  orders      ${pair(c.orders)} match (${report.orders?.created ?? 0} new, ${report.orders?.existing ?? 0} already there); order totals ${pair(c.orderTotal)} IQD; next number ${report.nextOrderNumber ?? '—'}`,
    );
  if (c.staff) console.log(`  staff       ${pair(c.staff)}`);
  if (report.instagram) console.log(`  instagram   ${report.instagram}`);
  if (c.uploads)
    console.log(
      `  uploads     ${pair(c.uploads)} identical (${report.uploads?.copied ?? 0} copied, ${report.uploads?.same ?? 0} already present)`,
    );
  for (const w of report.warnings) console.log(`  warning     ${w}`);
  for (const p of report.problems) console.log(`  PROBLEM     ${p}`);
  if (!opt['dry-run'] && !opt['verify-only'])
    console.log(
      `  report      ${join(backupDir, 'import-report.json')}\n  originals   ${join(backupDir, 'legacy-data')} (copy of the files that were read)`,
    );
  process.exit(code);
}
