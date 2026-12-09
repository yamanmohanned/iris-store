import assert from 'node:assert/strict';
import { test } from 'node:test';
import bcrypt from 'bcryptjs';
import { empty, int, mediaUrl, phone, slug, str, asciiLower, asciiUpper } from '../src/common/validators.js';
import { Fail } from '../src/common/fail.js';
import { passwordProblem } from '../src/auth/password-policy.js';
import { cleanPermissions, allows } from '../src/auth/permissions.js';
import { hasImageDimensions, sniff } from '../src/uploads/sniff.js';
import { loadConfig } from '../src/config/app-config.js';
import { GIF, PNG, MP4, WOFF2, FAKE_JPG } from './support/harness.js';

const throwsFail = (fn: () => unknown, re?: RegExp) => assert.throws(fn, (e) => e instanceof Fail && (!re || re.test(e.message)));

test('empty() follows PHP semantics', () => {
  for (const v of [undefined, null, '', '0', 0, false, [], {}]) assert.equal(empty(v), true, JSON.stringify(v));
  for (const v of ['a', '00', 1, true, [0], ' ']) assert.equal(empty(v), false, JSON.stringify(v));
});

test('ASCII-only case folding leaves Arabic and non-ASCII letters alone', () => {
  assert.equal(asciiLower('ABC İ قلادة'), 'abc İ قلادة');
  assert.equal(asciiUpper('abc ß قلادة'), 'ABC ß قلادة');
});

test('str trims PHP-style, enforces length in characters and required', () => {
  assert.equal(str('  نور  ', 10), 'نور');
  assert.equal(str(undefined, 10), '');
  throwsFail(() => str('', 10, true, 'الاسم'), /الاسم/);
  throwsFail(() => str('x'.repeat(11), 10));
  assert.equal(str('😀😀😀', 3), '😀😀😀'); // astral characters count once
});

test('int accepts numeric strings, rejects junk and out-of-range', () => {
  assert.equal(int('3', 1, 10), 3);
  throwsFail(() => int('abc', 1, 10));
  throwsFail(() => int(11, 1, 10));
  throwsFail(() => int(0, 1, 10));
});

test('phone normalises Iraqi mobile numbers and rejects others', () => {
  assert.equal(phone('07701234567'), '07701234567');
  assert.equal(phone('12345'), null);
  assert.equal(phone('0770123456789'), null);
});

test('slug and media URL validators', () => {
  assert.equal(slug('rose-gold-1'), 'rose-gold-1');
  assert.equal(mediaUrl('/uploads/2026/01/a.png'), '/uploads/2026/01/a.png');
  assert.equal(mediaUrl('https://cdn.example.com/a.jpg'), 'https://cdn.example.com/a.jpg');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//evil.com/a.png', 'ftp://x/a.png']) {
    throwsFail(() => mediaUrl(bad));
  }
});

test('password policy', () => {
  assert.equal(passwordProblem('Garnet-Sky-71', 'owner'), null);
  assert.notEqual(passwordProblem('short1A', 'owner'), null);
  assert.notEqual(passwordProblem('', 'owner'), null);
  assert.notEqual(passwordProblem('password123', 'owner'), null);
  assert.notEqual(passwordProblem('12345678', 'owner'), null);
  assert.notEqual(passwordProblem('aaaaaaaaaa', 'owner'), null);
  assert.notEqual(passwordProblem('xx-owner-xx-77', 'owner'), null); // contains the username
  throwsFail(() => slug('Bad Slug'));
  throwsFail(() => slug('a_b'));
});

test('permissions: unknown sections/levels collapse to none; edit implies view', () => {
  const p = cleanPermissions({ orders: 'edit', products: 'view', categories: 'root', settings: 7, extra: 'edit' });
  assert.deepEqual(p, { orders: 'edit', products: 'view', categories: 'none', settings: 'none' });
  assert.equal(allows(p, 'orders', 'view'), true);
  assert.equal(allows(p, 'products', 'edit'), false);
  assert.equal(allows(p, 'settings', 'view'), false);
  assert.equal(allows(null, 'orders'), false);
});

test('bcrypt interop: the PHP-manual $2y$ vector verifies', async () => {
  // From the PHP manual for password_verify(); bcryptjs reads $2y$ natively or via $2b$.
  const phpHash = '$2y$07$BCryptRequires22Chrcte/VlQH0piJtjXl.0t1XkA8pw9dMXTpOq';
  assert.equal(await bcrypt.compare('rasmuslerdorf', phpHash), true);
  assert.equal(await bcrypt.compare('wrong', phpHash), false);
});

test('sniff identifies real signatures and refuses mislabelled data', () => {
  assert.equal(sniff(PNG)?.family, 'image');
  assert.equal(sniff(GIF)?.family, 'image');
  assert.equal(sniff(WOFF2)?.family, 'font');
  assert.equal(sniff(MP4)?.family, 'video');
  assert.equal(sniff(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  assert.equal(sniff(Buffer.from('<?php echo 1;')), null);
  assert.equal(sniff(Buffer.from('<html><script>alert(1)</script>')), null);
});

test('hasImageDimensions accepts decodable images and rejects signature-only fakes', () => {
  assert.equal(hasImageDimensions(PNG, 'png'), true);
  assert.equal(hasImageDimensions(GIF, 'gif'), true);
  assert.equal(hasImageDimensions(FAKE_JPG, 'jpg'), false);
});

test('config: defaults, argon2 refusal, invalid site URL', () => {
  const c = loadConfig({ IRIS_ADMIN_PASSWORD: 'Garnet-Sky-71' });
  assert.equal(c.bcryptCost, 12);
  assert.throws(() => loadConfig({ IRIS_ADMIN_PASSWORD: '$argon2id$v=19$m=65536,t=4,p=1$abc$def' }), /argon2/i);
  assert.throws(() => loadConfig({ IRIS_ADMIN_PASSWORD: 'Garnet-Sky-71', IRIS_SITE_URL: 'not a url' }));
});
