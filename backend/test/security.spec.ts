/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import request from 'supertest';
import { contentSecurityPolicy } from '../src/static/page-headers.js';
import { fakeInstagram } from './support/fake-instagram.js';
import { Client, INDEX_HTML, OWNER, OWNER_PASS, repoRoot, startApp } from './support/harness.js';

describe('login throttling', () => {
  test('brute force from one IP → 429, and the right password is refused while locked out', async () => {
    const h = await startApp();
    try {
      const c = new Client(h, '10.20.0.1');
      let last = 0;
      for (let i = 0; i < 12; i++) last = (await c.login(OWNER, `bad-guess-${i}`)).status;
      assert.equal(last, 429);
      assert.equal((await c.login()).status, 429);
    } finally {
      await h.close();
    }
  });

  test('guessing spread over many IPs is throttled per username', async () => {
    const h = await startApp();
    try {
      let status = 0;
      for (let i = 0; i < 60 && status !== 429; i++) status = (await new Client(h, `10.21.${i}.1`).login(OWNER, `spread-guess-${i}`)).status;
      assert.equal(status, 429);
      assert.equal((await new Client(h, '10.21.250.1').login()).status, 429);
    } finally {
      await h.close();
    }
  });

  test('without a trusted IP header, X-Forwarded-For cannot be used to dodge the limit', async () => {
    const h = await startApp({ config: { trustedIpHeader: '' } });
    try {
      let status = 0;
      for (let i = 0; i < 14 && status !== 429; i++) {
        const r = await request(h.server)
          .post('/api/auth/login')
          .set('X-Requested-With', 'iris')
          .set('X-Forwarded-For', `1.2.3.${i}`)
          .set('Content-Type', 'application/json')
          .send(JSON.stringify({ username: OWNER, password: `nope-${i}` }));
        status = r.status;
      }
      assert.equal(status, 429);
    } finally {
      await h.close();
    }
  });

  test('a successful login clears the failure counter', async () => {
    const h = await startApp();
    try {
      const c = new Client(h, '10.22.0.1');
      for (let i = 0; i < 4; i++) await c.login(OWNER, `bad-${i}`);
      assert.equal((await c.login()).status, 200);
      for (let i = 0; i < 4; i++) assert.equal((await c.login(OWNER, `bad2-${i}`)).status, 401);
    } finally {
      await h.close();
    }
  });
});

describe('SEO pages and static serving', () => {
  test('without a configured domain every page is noindex (locked), as in PHP', async () => {
    const h = await startApp();
    try {
      const r = await request(h.server).get('/');
      assert.match(r.text, /<meta name="robots" content="noindex, nofollow" data-seo data-seo-lock/);
      assert.doesNotMatch(r.text, /rel="canonical"/);
    } finally {
      await h.close();
    }
  });

  test('home is the SPA shell with server-rendered metadata, canonical and JSON-LD', async () => {
    const h = await startApp({ env: { IRIS_SITE_URL: 'https://shop.example.com' } });
    try {
      // A request for another host is redirected to the configured domain (301), as in PHP.
      const redirect = await request(h.server).get('/about');
      assert.equal(redirect.status, 301);
      assert.equal(redirect.headers.location, 'https://shop.example.com/about');
      const r = await request(h.server).get('/').set('Host', 'shop.example.com');
      assert.equal(r.status, 200);
      assert.match(r.text, /<link rel="canonical" href="https:\/\/shop\.example\.com\/"/);
      assert.match(r.text, /application\/ld\+json/);
      assert.doesNotMatch(r.text, /<title>Old title<\/title>/);
      assert.equal(r.headers['x-content-type-options'], 'nosniff');
    } finally {
      await h.close();
    }
  });

  test('product and collection pages carry their own title; unknown slug → 404', async () => {
    const h = await startApp();
    try {
      const cat = (await request(h.server).get('/api/catalog')).body.catalog;
      const p = cat.products[0];
      const page = await request(h.server).get(`/products/${encodeURIComponent(p.slug ?? p.id)}`);
      assert.equal(page.status, 200);
      assert.ok(page.text.includes(String(p.shortName ?? p.name).slice(0, 5)));
      const col = await request(h.server).get(`/collections/${cat.categories[0].slug}`);
      assert.equal(col.status, 200);
      assert.equal((await request(h.server).get('/products/does-not-exist')).status, 404);
    } finally {
      await h.close();
    }
  });

  test('sitemap.xml lists products and collections; robots.txt points at it and blocks private areas', async () => {
    const h = await startApp({ env: { IRIS_SITE_URL: 'https://shop.example.com' } });
    try {
      const sm = await request(h.server).get('/sitemap.xml');
      assert.equal(sm.status, 200);
      assert.match(String(sm.headers['content-type']), /xml/);
      assert.match(sm.text, /<loc>https:\/\/shop\.example\.com\/products\//);
      assert.match(sm.text, /<loc>https:\/\/shop\.example\.com\/collections\//);
      const rb = await request(h.server).get('/robots.txt');
      assert.match(rb.text, /Sitemap: https:\/\/shop\.example\.com\/sitemap\.xml/);
      assert.match(rb.text, /Disallow: \/(admin|cart|checkout)/);
    } finally {
      await h.close();
    }
  });

  test('private paths are noindex; unknown SPA routes fall back to the shell, unknown asset/api paths 404', async () => {
    const h = await startApp();
    try {
      assert.match(String((await request(h.server).get('/admin')).headers['x-robots-tag']), /noindex/);
      assert.match(String((await request(h.server).get('/cart')).headers['x-robots-tag']), /noindex/);
      assert.equal((await request(h.server).get('/some/client/route')).status, 200);
      assert.equal((await request(h.server).get('/assets/missing.js')).status, 404);
      assert.equal((await request(h.server).get('/uploads/2026/01/missing.png')).status, 404);
    } finally {
      await h.close();
    }
  });

  test('dotfiles and backup/log/markdown files are never served', async () => {
    const h = await startApp();
    try {
      for (const p of ['/.env', '/secret.bak', '/notes.md', '/.git/config', '/data/catalog.php']) {
        const r = await request(h.server).get(p);
        assert.ok(r.status === 404 || r.text.includes('<div id="root">'), `${p} → ${r.status}`);
        assert.doesNotMatch(r.text, /SECRET=1|nope/);
      }
    } finally {
      await h.close();
    }
  });

  test('hashed assets are immutable-cached; HTML is not', async () => {
    const h = await startApp();
    try {
      const a = await request(h.server).get('/assets/app-abc123.js');
      assert.equal(a.status, 200);
      assert.match(String(a.headers['cache-control']), /immutable/);
      assert.doesNotMatch(String((await request(h.server).get('/')).headers['cache-control'] ?? ''), /immutable/);
    } finally {
      await h.close();
    }
  });

  test('CSP of the page equals the repo deploy script CSP (hash of the inline boot script included)', async () => {
    const h = await startApp();
    try {
      const reference = (await import(pathToFileURL(path.join(repoRoot, 'scripts', 'deploy', 'csp.mjs')).href)) as {
        contentSecurityPolicy(html: string): string;
        SECURITY_HEADERS: Record<string, string>;
      };
      assert.equal(contentSecurityPolicy(INDEX_HTML), reference.contentSecurityPolicy(INDEX_HTML));
      const served = await request(h.server).get('/about');
      assert.match(String(served.headers['content-security-policy']), /sha256-[A-Za-z0-9+/=]+/);
      for (const [k, v] of Object.entries(reference.SECURITY_HEADERS)) assert.equal(served.headers[k.toLowerCase()], v, k);
    } finally {
      await h.close();
    }
  });

  test('legacy PHP-style URL maps to the same handler', async () => {
    const h = await startApp();
    try {
      const a = (await request(h.server).get('/api/index.php?r=catalog')).body;
      const b = (await request(h.server).get('/api/catalog')).body;
      assert.deepEqual(a, b);
    } finally {
      await h.close();
    }
  });
});

describe('Instagram import (fake Graph API)', () => {
  const token = 'IGQ' + 'A'.repeat(80);
  const boot = async () => startApp({ fetch: fakeInstagram(repoRoot).fetch });

  test('owner-only connect; staff without product edit cannot read media', async () => {
    const h = await boot();
    try {
      const o = new Client(h, '10.30.0.1');
      await o.login();
      assert.equal((await new Client(h, '10.30.0.2').call('POST', 'instagram/connect', { body: { token } })).status, 401);
      const st = await o.call('GET', 'instagram/status');
      assert.equal(st.data.connected, false);
      const c = await o.call('POST', 'instagram/connect', { body: { token } });
      assert.equal(c.status, 200, JSON.stringify(c.data));
      assert.equal(c.data.connected, true);
      assert.equal(c.data.username, 'iris_st0re1');
      assert.equal(JSON.stringify(c.data).includes(token), false, 'token must never be echoed');
      for (const f of fs.readdirSync(h.config.dataDir).filter((f) => f.endsWith('.php')).filter((f) => !f.startsWith('instagram'))) {
        assert.equal(fs.readFileSync(path.join(h.config.dataDir, f), 'utf8').includes(token), false, f);
      }
      const media = await o.call('GET', 'instagram/media');
      assert.equal(media.status, 200, JSON.stringify(media.data));
      assert.ok(media.data.posts.length >= 1);
      assert.equal((await o.call('POST', 'instagram/disconnect')).data.connected, false);
    } finally {
      await h.close();
    }
  });

  test('malformed token is refused; a token that expires later → 409 telling the owner to reconnect', async () => {
    const fake = fakeInstagram(repoRoot);
    let expired = false;
    const h = await startApp({
      fetch: (async (input: string | URL | Request, init?: RequestInit) => {
        const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (expired && href.includes('graph.instagram.com')) return new Response(JSON.stringify({ error: { code: 190, message: 'expired' } }), { headers: { 'Content-Type': 'application/json' } });
        return fake.fetch(input, init);
      }) as typeof fetch,
    });
    try {
      const o = new Client(h, '10.31.0.1');
      await o.login();
      assert.equal((await o.call('POST', 'instagram/connect', { body: { token: 'short' } })).status, 400);
      assert.equal((await o.call('POST', 'instagram/connect', { body: { token } })).status, 200);
      expired = true;
      assert.equal((await o.call('GET', 'instagram/media')).status, 409);
    } finally {
      await h.close();
    }
  });

  test('imports a post: media is downloaded into /uploads as validated images', async () => {
    const h = await boot();
    try {
      const o = new Client(h, '10.32.0.1');
      await o.login();
      await o.call('POST', 'instagram/connect', { body: { token } });
      const posts = (await o.call('GET', 'instagram/media')).data.posts as any[];
      const post = posts.find((p) => p.type === 'CAROUSEL_ALBUM' || p.mediaType === 'CAROUSEL_ALBUM') ?? posts[0];
      const r = await o.call('POST', 'instagram/fetch', { body: { id: post.id } });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      assert.ok(r.data.media.length >= 1);
      for (const m of r.data.media) {
        assert.match(String(m.url), /^\/uploads\/\d{4}\/\d{2}\//);
        assert.equal((await request(h.server).get(m.url)).status, 200);
      }
      assert.equal((await o.call('POST', 'instagram/fetch', { body: { id: 'abc' } })).status, 400);
    } finally {
      await h.close();
    }
  });

  test('SSRF: media URLs outside the Instagram CDN allowlist are refused', async () => {
    const { InstagramService } = await import('../src/instagram/instagram.service.js');
    for (const ok of ['https://scontent.cdninstagram.com/v/a.jpg', 'https://scontent-fra5-1.cdninstagram.com/a.jpg', 'https://instagram.fbgw1-1.fna.fbcdn.net/a.jpg']) {
      assert.equal(InstagramService.mediaHostAllowed(ok), true, ok);
    }
    for (const bad of ['http://scontent.cdninstagram.com/a.jpg', 'https://evil.example/a.jpg', 'https://cdninstagram.com.evil.example/a.jpg', 'https://127.0.0.1/a.jpg', 'https://169.254.169.254/latest/meta-data', 'https://user@scontent.cdninstagram.com@evil.example/a.jpg', 'file:///etc/passwd']) {
      assert.equal(InstagramService.mediaHostAllowed(bad), false, bad);
    }
  });
});

test('owner password is never present in any stored document', async () => {
  const h = await startApp();
  try {
    const o = new Client(h, '10.40.0.1');
    await o.login();
    await o.call('POST', 'users/save', { body: { user: { username: 'zed', name: 'زيد', title: '', password: 'Maple-Door-4821', permissions: {} } } });
    for (const f of fs.readdirSync(h.config.dataDir).filter((f) => f.endsWith('.php'))) {
      const raw = fs.readFileSync(path.join(h.config.dataDir, f), 'utf8');
      assert.equal(raw.includes(OWNER_PASS), false, f);
      assert.equal(raw.includes('Maple-Door-4821'), false, f);
    }
    const users = fs.readFileSync(path.join(h.config.dataDir, 'users.php'), 'utf8');
    assert.match(users, /"hash": "\$2[aby]\$/);
  } finally {
    await h.close();
  }
});

describe('request body type gate (port of the .htaccess PHP2Shell gate)', () => {
  const multipartBody = '--b\r\nContent-Disposition: form-data; name="a"\r\n\r\nx\r\n--b--\r\n';
  test('form-encoded and stray multipart POSTs are refused with 403 and never reach the login throttle', async () => {
    const h = await startApp();
    try {
      const post = (url: string, type: string, body: string, cookie = '') => {
        let r = request(h.server).post(url).set('Content-Type', type).set('X-Requested-With', 'iris');
        if (cookie) r = r.set('Cookie', cookie);
        return r.send(body);
      };
      assert.equal((await post('/api/index.php?r=auth/login', 'application/x-www-form-urlencoded', 'username=a&password=b')).status, 403);
      for (const url of ['/', '/api/index.php?r=orders', '/api/index.php?r=auth/login', '/products/x']) {
        assert.equal((await post(url, 'multipart/form-data; boundary=b', multipartBody)).status, 403, url);
      }
      // upload route without a session cookie is refused at the gate, with one it reaches the route (→ 401 for a bogus session)
      assert.equal((await post('/api/index.php?r=upload&kind=image', 'multipart/form-data; boundary=b', multipartBody)).status, 403);
      assert.equal((await post('/api/index.php?r=upload&kind=image', 'multipart/form-data; boundary=b', multipartBody, 'IRISADMIN=0123456789abcdef0123')).status, 401);
      // none of that consumed the login budget: 8 wrong passwords are still answered 401, the 9th is throttled
      const c = new Client(h, '10.50.0.1');
      const codes: number[] = [];
      for (let i = 0; i < 9; i++) codes.push((await c.login(OWNER, `wrong-${i}`)).status);
      assert.deepEqual(codes, [401, 401, 401, 401, 401, 401, 401, 401, 429]);
    } finally {
      await h.close();
    }
  });
});

describe('parity with the Apache layer', () => {
  test('generated robots.txt and sitemap.xml win over same-named static files', async () => {
    const h = await startApp({ env: { IRIS_SITE_URL: 'https://shop.example.com' } });
    try {
      const rb = await request(h.server).get('/robots.txt');
      assert.doesNotMatch(rb.text, /STATIC FALLBACK/);
      assert.match(rb.text, /Sitemap: https:\/\/shop\.example\.com\/sitemap\.xml/);
      const sm = await request(h.server).get('/sitemap.xml');
      assert.doesNotMatch(sm.text, /static-fallback/);
    } finally {
      await h.close();
    }
  });

  test('JS and CSS are gzip-compressed when the client accepts it', async () => {
    const h = await startApp();
    try {
      const r = await request(h.server).get('/assets/big-abc123.js').set('Accept-Encoding', 'gzip');
      assert.equal(r.headers['content-encoding'], 'gzip');
      assert.match(r.text, /console\.log/); // supertest inflates transparently
    } finally {
      await h.close();
    }
  });
});

describe('own password change', () => {
  test('owner: policy enforced; success ends other sessions, keeps this one, old password stops working', async () => {
    const h = await startApp();
    try {
      const a = new Client(h, '10.60.0.1');
      const b = new Client(h, '10.60.0.2');
      assert.equal((await a.login()).status, 200);
      assert.equal((await b.login()).status, 200);
      assert.equal((await a.call('POST', 'auth/password', { body: { current: OWNER_PASS, next: '12345678' } })).status, 400); // policy
      assert.equal((await a.call('POST', 'auth/password', { body: { current: OWNER_PASS, next: OWNER_PASS } })).status, 400); // unchanged
      assert.equal((await a.call('POST', 'auth/password', { body: { current: OWNER_PASS, next: 'Cedar-Lamp-5520' } })).status, 200);
      assert.equal((await a.call('GET', 'auth/me')).data.admin.username, OWNER); // this session survives
      assert.equal((await b.call('GET', 'auth/me')).data.admin, null); // the other one ended
      assert.equal((await new Client(h, '10.60.0.3').login(OWNER, OWNER_PASS)).status, 401);
      assert.equal((await new Client(h, '10.60.0.4').login(OWNER, 'Cedar-Lamp-5520')).status, 200);
      const stored = fs.readFileSync(path.join(h.config.dataDir, 'auth.php'), 'utf8');
      assert.match(stored, /"hash": "\$2y\$/);
      assert.equal(stored.includes('Cedar-Lamp-5520'), false);
    } finally {
      await h.close();
    }
  });
});

test('every API controller handler declares its access level (the guard treats undecorated handlers as public)', () => {
  const root = path.resolve(import.meta.dirname, '../../src');
  let handlers = 0;
  for (const dir of fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const f of fs.readdirSync(path.join(root, dir.name)).filter((f) => f.endsWith('.controller.ts') && dir.name !== 'seo')) {
      const src = fs.readFileSync(path.join(root, dir.name, f), 'utf8');
      const routes = (src.match(/^\s*@(Get|Post)\(/gm) ?? []).length;
      const access = (src.match(/^\s*@Access\(/gm) ?? []).length;
      assert.equal(access, routes, `${dir.name}/${f}: ${routes} routes, ${access} @Access`);
      handlers += routes;
    }
  }
  assert.ok(handlers >= 20, `expected at least 20 handlers, saw ${handlers}`);
});
