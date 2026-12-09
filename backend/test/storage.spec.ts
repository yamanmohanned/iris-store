import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { FileDocumentStore, IRIS_GUARD } from '../src/storage/file-document-store.js';
import { Mutex } from '../src/storage/mutex.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'iris-store-'));

test('reads a data file exactly as the PHP application wrote it (guard line + pretty JSON)', async () => {
  const dir = tmp();
  // Byte-for-byte what PHP `iris_write` produces: guard + json_encode(PRETTY_PRINT|UNESCAPED_UNICODE|UNESCAPED_SLASHES)
  const php = `${IRIS_GUARD}{\n    "next": 1056,\n    "orders": [\n        {\n            "id": 1055,\n            "customer": {\n                "name": "نور",\n                "phone": "07701234567"\n            },\n            "image": "/uploads/2026/10/a.jpg"\n        }\n    ]\n}`;
  fs.writeFileSync(path.join(dir, 'orders.php'), php);
  const store = new FileDocumentStore(dir);
  const orders = await store.read<{ next: number; orders: Array<{ id: number; customer: { name: string } }> }>('orders');
  assert.equal(orders?.next, 1056);
  assert.equal(orders?.orders[0].customer.name, 'نور');
  fs.rmSync(dir, { recursive: true });
});

test('writes the same byte format PHP reads: guard line, 4-space JSON, unescaped unicode and slashes', async () => {
  const dir = tmp();
  const store = new FileDocumentStore(dir);
  await store.write('catalog', { settings: { coupons: {}, whatsapp: '964770' }, name: 'قلادة', image: '/uploads/x.png', list: [] });
  const raw = fs.readFileSync(path.join(dir, 'catalog.php'), 'utf8');
  assert.ok(raw.startsWith('<?php http_response_code(404); exit; ?>\n{\n    "settings": {\n        "coupons": {},'));
  assert.ok(raw.includes('"name": "قلادة"') && raw.includes('"/uploads/x.png"') && raw.includes('"list": []'));
  assert.deepEqual(await store.read('catalog'), { settings: { coupons: {}, whatsapp: '964770' }, name: 'قلادة', image: '/uploads/x.png', list: [] });
  fs.rmSync(dir, { recursive: true });
});

test('a missing, empty or corrupt document reads as undefined, never throws', async () => {
  const dir = tmp();
  const store = new FileDocumentStore(dir);
  assert.equal(await store.read('nothing'), undefined);
  fs.writeFileSync(path.join(dir, 'broken.php'), `${IRIS_GUARD}{not json`);
  assert.equal(await store.read('broken'), undefined);
  fs.writeFileSync(path.join(dir, 'nul.php'), `${IRIS_GUARD}null`);
  assert.equal(await store.read('nul'), undefined);
  fs.rmSync(dir, { recursive: true });
});

test('document names cannot escape the data directory', async () => {
  const dir = tmp();
  const store = new FileDocumentStore(dir);
  for (const bad of ['../evil', 'a/../../b', '/abs', 'a//b', '', '.hidden', 'x\\y']) {
    await assert.rejects(() => store.write(bad, {}), /invalid document name/, bad);
  }
  fs.rmSync(dir, { recursive: true });
});

test('writes are atomic: no temp file is left behind and a failed write keeps the old content', async () => {
  const dir = tmp();
  const store = new FileDocumentStore(dir);
  await store.write('a', { v: 1 });
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
  await assert.rejects(() => store.write('a', 10n as unknown as object)); // BigInt cannot be serialised
  assert.deepEqual(await store.read('a'), { v: 1 });
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
  fs.rmSync(dir, { recursive: true });
});

test('transactions serialise read-modify-write: 50 concurrent increments lose nothing', async () => {
  const dir = tmp();
  const store = new FileDocumentStore(dir);
  await store.write('counter', { n: 0 });
  await Promise.all(
    Array.from({ length: 50 }, () =>
      store.transaction(async () => {
        const c = (await store.read<{ n: number }>('counter'))!;
        await new Promise((r) => setTimeout(r, Math.random() * 3));
        await store.write('counter', { n: c.n + 1 });
      }),
    ),
  );
  assert.equal((await store.read<{ n: number }>('counter'))!.n, 50);
  fs.rmSync(dir, { recursive: true });
});

test('a failing transaction does not block the next one', async () => {
  const m = new Mutex();
  await assert.rejects(() => m.run(async () => Promise.reject(new Error('boom'))), /boom/);
  assert.equal(await m.run(async () => 'ok'), 'ok');
});

test('backup keeps only the newest N copies and never touches other documents', async () => {
  const dir = tmp();
  const store = new FileDocumentStore(dir);
  await store.write('catalog', { v: 1 });
  await store.write('catalog-other', { v: 1 });
  for (let i = 0; i < 6; i++) {
    await store.backup('catalog', 3);
    await new Promise((r) => setTimeout(r, 2));
  }
  const files = fs.readdirSync(path.join(dir, 'backups'));
  assert.equal(files.filter((f) => f.startsWith('catalog-') && !f.startsWith('catalog-other')).length, 3);
  await store.backup('missing'); // no-op
  fs.rmSync(dir, { recursive: true });
});
