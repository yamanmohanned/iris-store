#!/usr/bin/env node
/**
 * Security scan of the running store (Next.js web + NestJS API), adapted from the original store's scanner.
 *
 *   node scripts/qa/security-scan.mjs
 *       starts a throw-away stack (production mode, empty PostgreSQL), creates an owner through the first-run setup
 *       code and runs every check, including the active ones (stored XSS, hostile uploads, cookie flags, login throttling)
 *   node scripts/qa/security-scan.mjs --base <url>
 *       passive checks only: read-only, safe on a live site
 *   node scripts/qa/security-scan.mjs --base <url> --owner user:password
 *       + active checks (creates test data and removes it again; do not point it at a store with real traffic unless you must)
 *
 *   --http-port <n>   port that should redirect http → https (default 80)     --local-ca   certificate from a local test CA
 *
 * Exit code 1 on any failure. Severity tags: [high] blocks launch, [medium] fix before launch, [low] document.
 */
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { startStack } from './stack.mjs';

const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const { chromium } = createRequire(join(root, 'package.json'))('@playwright/test');
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

let stack = null;
let base = (arg('--base') ?? '').replace(/\/+$/, '');
let ownerUser = '';
let ownerPass = '';
if (arg('--owner')) [ownerUser, ...[ownerPass]] = [arg('--owner').split(':')[0], arg('--owner').split(':').slice(1).join(':')];
const httpPort = Number(arg('--http-port') ?? 80);
const localCa = args.includes('--local-ca');
if (!base) {
  stack = await startStack({});
  base = stack.baseUrl;
}
const isHttps = base.startsWith('https://');
const API = '/api/v1';

let pass = 0;
let fail = 0;
const failures = [];
const check = (cond, label, severity = 'medium', extra = '') => {
  if (cond) pass++;
  else {
    fail++;
    failures.push(`[${severity}] ${label}`);
  }
  console.log(
    `${cond ? 'PASS' : 'FAIL'}  ${cond ? '' : `[${severity}] `}${label}${!cond && extra ? `\n        ${String(extra).slice(0, 300)}` : ''}`,
  );
};
const section = (t) => console.log(`\n== ${t}`);

/** Raw request: lets us forge Host and read every header. */
function raw(method, path, { headers = {}, body = null, host = null } = {}) {
  const u = new URL(base);
  const lib = u.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const r = lib.request(
      {
        host: u.hostname,
        servername: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path,
        method,
        headers: { ...(host ? { Host: host } : {}), ...headers },
        rejectUnauthorized: !localCa,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            setCookie: res.headers['set-cookie'] ?? [],
            text: Buffer.concat(chunks).toString('utf8'),
          }),
        );
      },
    );
    r.on('error', reject);
    r.setTimeout(30000, () => r.destroy(new Error('timeout')));
    if (body) r.write(body);
    r.end();
  });
}
const get = (p, o) => raw('GET', p, o);
const H = { 'Content-Type': 'application/json', 'X-Requested-With': 'iris' };
const json = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
};
const post = (path, data, cookie, extra = {}) =>
  raw('POST', path, { headers: { ...H, ...(cookie ? { Cookie: cookie } : {}), ...extra }, body: JSON.stringify(data) });
const send = (method, path, data, cookie) =>
  raw(method, path, { headers: { ...H, ...(cookie ? { Cookie: cookie } : {}) }, body: data === undefined ? null : JSON.stringify(data) });
const getA = (path, cookie) => raw('GET', path, { headers: { 'X-Requested-With': 'iris', ...(cookie ? { Cookie: cookie } : {}) } });
const sessionCookie = (r) => r.setCookie.findLast((c) => c.startsWith('iris_session='));

/* ───────────────────────── 1) sensitive files ───────────────────────── */
section('Sensitive files and folders are not served');
const SENSITIVE = [
  '/.env',
  '/.env.local',
  '/.env.production',
  '/.git/config',
  '/.git/HEAD',
  '/package.json',
  '/pnpm-lock.yaml',
  '/pnpm-workspace.yaml',
  '/docker-compose.yml',
  '/prisma/schema.prisma',
  '/prisma/seed.ts',
  '/prisma.config.ts',
  '/apps/api/dist/main.js',
  '/apps/api/package.json',
  '/apps/web/next.config.ts',
  '/apps/web/src/proxy.ts',
  '/node_modules/.package-lock.json',
  '/.data/',
  '/.data/postgres/PG_VERSION',
  '/scripts/migration/import-legacy.mjs',
  '/docs/DEPLOYMENT-GUIDE.md',
  '/_next/../.env',
  '/uploads/../.env',
  '/uploads/..%2f.env',
  '/uploads/%2e%2e/%2e%2e/etc/passwd',
  '/uploads/..\\..\\.env',
  '/uploads//etc/passwd',
  '/uploads/x.php',
  '/uploads/x.html',
  '/uploads/x.svg',
  '/uploads/.htaccess',
  '/phpinfo.php',
  '/info.php',
  '/backup.zip',
  '/db.sql',
  '/dump.sql',
  `${API}/docs`,
  `${API}/docs-json`,
  `${API}/openapi.json`,
  `${API}/swagger`,
  '/api/docs',
  '/swagger',
  '/graphql',
  '/metrics',
  '/actuator/health',
  '/_next/server/app/page.js',
  '/_next/static/../../.env',
];
const LEAK = /DATABASE_URL|APP_SECRET|password_hash|passwordHash|BEGIN (RSA|PRIVATE)|root:x:0:0|AKIA[0-9A-Z]{16}|\[core\]|Index of \//;
const exposed = [];
for (const p of SENSITIVE) {
  const r = await get(p);
  const leaks = LEAK.test(r.text);
  // the framework normalises some paths with a 308 (double slash, backslash, trailing slash): judge where it leads
  const resolved =
    r.status === 308 && r.headers.location
      ? await get(new URL(r.headers.location, base).pathname + new URL(r.headers.location, base).search)
      : r;
  const denied = [400, 401, 403, 404, 405].includes(resolved.status) && !LEAK.test(resolved.text);
  // an unknown path may answer with the storefront's 404 page (status 404) but never with a file
  if (leaks || !denied) exposed.push(`${p} → ${r.status}`);
}
check(
  exposed.length === 0,
  `${SENSITIVE.length} sensitive paths (config, source, git, env, traversal, API docs) are not reachable`,
  'high',
  exposed.join(' | '),
);
for (const p of ['/uploads/', '/_next/static/', '/images/', '/fonts/']) {
  const r = await get(p);
  check(!/Index of \//.test(r.text) && ![200].includes(r.status), `no directory listing for ${p} (${r.status})`, 'medium');
}

/* ───────────────────────── 2) headers ───────────────────────── */
section('Security headers and CSP');
for (const p of ['/', '/products/anything', '/admin/login', '/checkout']) {
  const r = await get(p);
  const h = r.headers;
  const csp = String(h['content-security-policy'] ?? '');
  const scriptSrc = (/script-src([^;]*)/.exec(csp) ?? [])[1] ?? '';
  check(!!csp && /default-src 'self'/.test(csp), `${p}: CSP present with default-src 'self'`, 'high', csp);
  check(
    /'nonce-[A-Za-z0-9+/=_-]{16,}'/.test(scriptSrc) &&
      !/'unsafe-inline'|'unsafe-eval'|\*|http:/.test(scriptSrc.replace(/'strict-dynamic'/, '')),
    `${p}: script-src uses a nonce, no unsafe-inline/unsafe-eval/wildcards`,
    'high',
    scriptSrc,
  );
  const nonce = /'nonce-([^']+)'/.exec(scriptSrc)?.[1];
  const inline = [...r.text.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/g)].map((m) => m[0]);
  check(
    !!nonce && inline.every((tag) => tag.includes(`nonce="${nonce}"`)),
    `${p}: every inline <script> carries the request's nonce (${inline.length} inline)`,
    'high',
    inline.find((t) => !t.includes(`nonce="${nonce}"`)),
  );
  check(
    /frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp) && /base-uri 'self'/.test(csp) && /form-action 'self'/.test(csp),
    `${p}: frame-ancestors / object-src / base-uri / form-action restricted`,
    'medium',
    csp,
  );
  check(String(h['x-frame-options'] ?? '').toUpperCase() === 'DENY', `${p}: X-Frame-Options DENY`, 'medium');
  check(h['x-content-type-options'] === 'nosniff', `${p}: nosniff`, 'medium');
  check(!!h['referrer-policy'], `${p}: Referrer-Policy`, 'low');
  check(!!h['permissions-policy'], `${p}: Permissions-Policy`, 'low');
  check(!h['x-powered-by'], `${p}: no X-Powered-By`, 'low', h['x-powered-by']);
  if (isHttps)
    check(
      Number(/max-age=(\d+)/.exec(String(h['strict-transport-security'] ?? ''))?.[1] ?? 0) >= 15552000,
      `${p}: HSTS for at least six months`,
      'medium',
    );
}
{
  const a = (await get('/')).headers['content-security-policy'];
  const b = (await get('/')).headers['content-security-policy'];
  check(a !== b, 'the CSP nonce changes on every request', 'high');
}

/* ───────────────────────── 3) API ───────────────────────── */
section('API: CORS, CSRF, error leakage, authentication');
{
  const evil = 'https://evil.example';
  const cors = await get(`${API}/catalog`, { headers: { Origin: evil } });
  check(
    !cors.headers['access-control-allow-origin'],
    'no CORS header for a foreign origin',
    'high',
    cors.headers['access-control-allow-origin'],
  );
  const pre = await raw('OPTIONS', `${API}/auth/login`, {
    headers: { Origin: evil, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-requested-with' },
  });
  check(!pre.headers['access-control-allow-origin'], 'preflight from a foreign origin gets no permission', 'high');
  const login = (headers) =>
    raw('POST', `${API}/auth/login`, {
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ username: 'nobody', password: 'x'.repeat(12) }),
    });
  const noHeader = await login({});
  check(noHeader.status === 403, 'POST without X-Requested-With is refused (CSRF)', 'high', noHeader.status);
  const crossOrigin = await login({ 'X-Requested-With': 'iris', Origin: evil });
  check(crossOrigin.status === 403, 'POST with the header but a foreign Origin is refused', 'high', crossOrigin.status);
  const crossReferer = await login({ 'X-Requested-With': 'iris', Origin: 'null' });
  check(crossReferer.status === 403, 'POST with Origin: null is refused', 'high', crossReferer.status);
  const unknown = await get(`${API}/does/not/exist`);
  check(
    unknown.status === 404 && !/[A-Za-z]:\\|node_modules|\bat .*\.(ts|js):\d+|Stack trace|PrismaClient|ECONNREFUSED/.test(unknown.text),
    'unknown route: clean 404 without paths or stack traces',
    'medium',
    unknown.text,
  );
  const badJson = await raw('POST', `${API}/orders`, {
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'iris' },
    body: '{"customer":',
  });
  check(
    badJson.status === 400 && !/node_modules|\.js:\d+|SyntaxError|Stack trace/.test(badJson.text),
    'broken JSON: clean 400',
    'medium',
    badJson.text,
  );
  const wrongShape = await post(`${API}/orders`, { customer: 'x', lines: 'y', __proto__: { admin: true } });
  check(
    wrongShape.status === 400 && !/node_modules|\.js:\d+|Stack trace|Prisma/.test(wrongShape.text),
    'wrong data shape is rejected by validation (400), nothing internal in the message',
    'medium',
    wrongShape.text,
  );
  for (const m of ['PUT', 'DELETE', 'PATCH']) {
    const r = await raw(m, `${API}/catalog`, { headers: { 'X-Requested-With': 'iris' } });
    check([404, 405, 501, 403, 401].includes(r.status), `${m} on the catalog is not accepted (${r.status})`, 'low');
  }
  // TRACE must never be echoed back (cross-site tracing). Next.js answers a bare 500 for it; the production Caddyfile refuses it with 405 before it gets here.
  const trace = await raw('TRACE', `${API}/catalog`, { headers: { 'X-Requested-With': 'iris', Cookie: 'probe=1' } });
  check(trace.status !== 200 && !/probe=1/.test(trace.text), `TRACE is not echoed back (${trace.status})`, 'medium');
  check(/no-store/.test(String(unknown.headers['cache-control'] ?? '')), 'API responses are not cached', 'low');
  const anon = await get(`${API}/catalog`);
  check(anon.setCookie.length === 0, 'a visitor receives no cookie', 'low', anon.setCookie.join(';'));
  check(/noindex/.test(String(anon.headers['x-robots-tag'] ?? '')), 'API responses are not indexed', 'low');
  const publicCatalog = anon.text;
  check(
    !/"couponCodes"|"coupons"\s*:\s*\{[^}]*"percent"/.test(publicCatalog) && !/passwordHash|tokenCipher/.test(publicCatalog),
    'the public catalog does not expose coupon codes, hashes or tokens',
    'high',
  );
  const PROTECTED = [
    ['GET', '/admin/orders'],
    ['GET', '/admin/orders/1055'],
    ['PATCH', '/admin/orders/1055/status'],
    ['GET', '/admin/staff'],
    ['POST', '/admin/staff'],
    ['GET', '/admin/instagram'],
    ['GET', '/admin/instagram/media'],
    ['POST', '/admin/instagram/connection'],
    ['GET', '/admin/catalog'],
    ['POST', '/admin/catalog/import'],
    ['GET', '/admin/analytics/overview'],
    ['GET', '/admin/customers'],
    ['GET', '/admin/inventory'],
    ['POST', '/admin/products'],
    ['POST', '/admin/categories'],
    ['PUT', '/admin/settings/store'],
    ['PUT', '/admin/settings/branding'],
    ['POST', '/admin/uploads'],
    ['POST', '/admin/system/reset'],
    ['POST', '/auth/password'],
  ];
  const open = [];
  for (const [m, p] of PROTECTED) {
    const noMark = await raw(m, API + p, { headers: { 'Content-Type': 'application/json' }, body: m === 'GET' ? null : '{}' });
    const marked = await raw(m, API + p, { headers: { ...H }, body: m === 'GET' ? null : '{}' });
    if (![401, 403, 404].includes(noMark.status) || marked.status !== 401 || /"orders"\s*:\s*\[|"users"\s*:/.test(marked.text))
      open.push(`${m} ${p} → ${noMark.status}/${marked.status}`);
  }
  check(
    open.length === 0,
    `${PROTECTED.length} protected endpoints answer 401 without a session (and nothing else)`,
    'high',
    open.join(' | '),
  );
  const tracking = await post(`${API}/orders/track`, { id: 1055, phone: '07700000000' });
  check(
    [400, 404].includes(tracking.status) && !/customer|total/.test(tracking.text),
    `order tracking needs the right phone: wrong phone leaks nothing (${tracking.status})`,
    'high',
    tracking.text,
  );
  const enumerate = await get(`${API}/orders/1055`);
  check(
    [401, 403, 404].includes(enumerate.status),
    `orders cannot be enumerated by number without logging in (${enumerate.status})`,
    'high',
  );
  for (const [user, pass] of [
    ['owner', 'demo1234'],
    ['owner', 'CHANGE-ME'],
    ['admin', 'admin'],
    ['owner', 'password123456'],
  ]) {
    const r = await post(`${API}/auth/login`, { username: user, password: pass });
    check(r.status !== 200 && !sessionCookie(r), `login as ${user} with a default/common password is refused (${r.status})`, 'high');
  }
  const setup = await get(`${API}/setup`);
  check(
    setup.status === 200 || setup.status === 404 || setup.status === 401 || setup.status === 410,
    `GET /setup answers cleanly (${setup.status})`,
    'low',
  );
  const guess = await post(`${API}/setup`, { code: 'AAAA-BBBB', name: 'x', username: 'attacker', password: 'Attacker-Pass-123!' });
  check(guess.status >= 400 && !sessionCookie(guess), `setup with a guessed code is refused (${guess.status})`, 'high', guess.text);
}

/* ───────────────────────── 3b) body and content-type gates ───────────────────────── */
section('Request body limits and content types');
{
  const big = JSON.stringify({ customer: { name: 'x'.repeat(200 * 1024) } });
  for (const r of ['orders', 'auth/login', 'orders/track']) {
    const x = await post(`${API}/${r}`, JSON.parse(big));
    check(x.status === 413 || x.status === 400, `a 200KB body to ${r} is refused (${x.status})`, 'medium');
  }
  const form = await raw('POST', `${API}/auth/login`, {
    headers: { 'X-Requested-With': 'iris', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'username=a&password=b',
  });
  check([400, 403, 415].includes(form.status) && !sessionCookie(form), `a form-encoded login is refused (${form.status})`, 'medium');
  const deep = '['.repeat(400) + ']'.repeat(400);
  const nested = await raw('POST', `${API}/orders`, { headers: H, body: deep });
  check(nested.status === 400, `deeply nested JSON is refused (${nested.status})`, 'medium');
  const health = await get(`${API}/health/ready`);
  check(
    health.status === 200 && !/postgres|password|DATABASE_URL|version/i.test(health.text.replace(/"postgres"\s*:\s*"?ok"?/i, '')),
    'health endpoint reveals nothing about versions or credentials',
    'low',
    health.text,
  );
}

/* ───────────────────────── 4) hostile pages ───────────────────────── */
section('Hostile page paths (injection, reflection, headers)');
{
  const xssPath = '/products/%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E';
  const r = await get(xssPath);
  check(
    !/<script>alert\(1\)/.test(r.text) && !/"><script>/.test(r.text),
    'a product path containing <script> is not reflected raw',
    'high',
  );
  const crlf = await get('/products/x%0d%0aSet-Cookie:%20pwn=1');
  check(!crlf.setCookie.some((c) => /pwn=1/.test(c)) && !('pwn' in crlf.headers), 'CRLF in the path adds no headers', 'high');
  const search = await get('/search?q=%22%3E%3Cscript%3Ealert(1)%3C/script%3E');
  check(!/<script>alert\(1\)/.test(search.text), 'a search query containing <script> is not reflected raw', 'high');
  const post = await raw('POST', '/products/x', { headers: { 'Content-Type': 'application/json' }, body: '{}' });
  check([400, 403, 404, 405].includes(post.status), `POST on a product page is not accepted (${post.status})`, 'low');
  const evilHost = await get('/', { host: 'evil.example' }).catch((e) => ({
    status: 0,
    headers: {},
    text: '',
    refused: e.code ?? e.message,
  }));
  const leaksHost = /evil\.example/.test(evilHost.headers.location ?? '');
  const bodyHasEvil =
    /<link rel="canonical" href="[^"]*evil\.example/.test(evilHost.text) || /og:url" content="[^"]*evil\.example/.test(evilHost.text);
  check(
    !leaksHost && !bodyHasEvil,
    `a forged Host header does not reach canonical, og:url or Location${evilHost.refused ? ' (connection refused)' : ''}`,
    'medium',
    `${evilHost.status} ${evilHost.headers.location ?? ''}`,
  );
  const long = await get('/products/' + 'a'.repeat(6000));
  check(long.status < 500, `a very long path does not cause a server error (${long.status})`, 'low');
  const bad = await get('/products/%E0%A4%A');
  check(bad.status < 500, `malformed percent-encoding does not cause a server error (${bad.status})`, 'low');
  const sm = await get('/sitemap.xml');
  check(sm.status === 200 && /^<\?xml/.test(sm.text) && !/<script/i.test(sm.text), 'sitemap.xml is valid XML', 'low');
}

/* ───────────────────────── 5) TLS ───────────────────────── */
section('TLS and HTTPS redirect');
if (isHttps) {
  const u = new URL(base);
  const info = await new Promise((resolve) => {
    const s = tls.connect({ host: u.hostname, port: Number(u.port) || 443, servername: u.hostname }, () => {
      resolve({ cert: s.getPeerCertificate(), proto: s.getProtocol(), authorized: s.authorized });
      s.end();
    });
    s.on('error', (e) => resolve({ error: e.message }));
  });
  check(!info.error && (info.authorized || localCa), 'trusted, valid certificate', 'high', info.error);
  if (!info.error) {
    const days = (new Date(info.cert.valid_to) - Date.now()) / 86400000;
    if (localCa)
      console.log(
        `• --local-ca: certificate lifetime (${Math.round(days * 24)} h) not checked; on the real domain it must be more than 14 days`,
      );
    else check(days > 14, `the certificate expires in ${Math.floor(days)} days (needs more than 14)`, 'medium');
    check(['TLSv1.2', 'TLSv1.3'].includes(info.proto), `protocol ${info.proto}`, 'medium');
  }
  const plain = await new Promise((resolve) => {
    const r = http.request({ host: u.hostname, port: httpPort, path: '/', method: 'GET', timeout: 15000 }, (res) => {
      res.resume();
      resolve({ status: res.statusCode, location: res.headers.location ?? '' });
    });
    r.on('error', () => resolve({ status: 0, location: '' }));
    r.on('timeout', () => r.destroy());
    r.end();
  });
  check(
    [301, 308].includes(plain.status) && plain.location.startsWith('https://'),
    'http:// redirects permanently to https://',
    'medium',
    JSON.stringify(plain),
  );
} else console.log('• Address is not https: TLS checks skipped (required before launch; the production Caddy setup terminates TLS)');

/* ───────────────────────── 6) secrets in the published JavaScript ───────────────────────── */
section('Secrets in the published JavaScript');
{
  const html = (await get('/')).text;
  const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]))];
  let all = '';
  for (const a of assets) all += (await get(a)).text;
  check(assets.length > 0, `found ${assets.length} JavaScript files to scan`, 'low');
  const secrets =
    /APP_SECRET|DATABASE_URL|postgres(?:ql)?:\/\/[^\s"']+:[^\s"']+@|SMTP_PASS|OWNER_SETUP_CODE|sk_live_|AKIA[0-9A-Z]{16}|EAA[A-Za-z0-9]{40,}|IGQ[A-Za-z0-9_-]{40,}|-----BEGIN/;
  check(!secrets.test(all), 'no credentials, connection strings or keys in the browser bundles', 'high', (secrets.exec(all) ?? [])[0]);
  if (stack) check(!all.includes(stack.setupCode), 'the one-time setup code is not in the browser bundles', 'high');
}

/* ───────────────────────── 7) active checks ───────────────────────── */
let session = '';
if (stack) {
  ownerUser = 'owner-scan';
  ownerPass = `Scan-${randomBytes(9).toString('hex')}-Aa1!`;
  const made = await post(`${API}/setup`, { code: stack.setupCode, name: 'مالك الفحص', username: ownerUser, password: ownerPass });
  check(
    made.status === 200 || made.status === 201,
    `first-run setup creates the owner with the one-time code (${made.status})`,
    'high',
    made.text,
  );
}
if (!ownerUser)
  console.log(
    '\n• Active checks (cookie, stored XSS, uploads, throttling) need --owner user:password, or run without --base for a throw-away stack',
  );
else await active();

async function active() {
  section('Active: sign-in and the session cookie');
  const unknownUser = await post(`${API}/auth/login`, { username: 'no-such-user-xyz', password: 'Wrong-pass-123!' });
  const wrongPass = await post(`${API}/auth/login`, { username: ownerUser, password: 'Wrong-pass-123!' });
  const msg = (r) => json(r.text).error ?? r.text;
  check(
    unknownUser.status === wrongPass.status && msg(unknownUser) === msg(wrongPass),
    'unknown user and wrong password answer identically (no account enumeration)',
    'medium',
    `${unknownUser.status}/${wrongPass.status}`,
  );

  const login = await post(`${API}/auth/login`, { username: ownerUser, password: ownerPass });
  check(login.status === 200, 'owner signs in', 'high', login.text);
  const header = sessionCookie(login);
  check(!!header, 'session cookie iris_session is set', 'high');
  const cookie = (header ?? '').split(';')[0];
  check(/HttpOnly/i.test(header ?? ''), 'cookie is HttpOnly', 'high', header);
  check(/SameSite=Strict/i.test(header ?? ''), 'cookie is SameSite=Strict', 'high', header);
  check(/Path=\//i.test(header ?? ''), 'cookie path is /', 'low', header);
  if (isHttps) check(/;\s*Secure/i.test(header ?? ''), 'cookie is Secure on HTTPS', 'high', header);
  check(!/token|hash|password/i.test(login.text), 'the login response carries no hash or token', 'high', login.text);
  const me = json((await getA(`${API}/auth/me`, cookie)).text);
  check(me.admin?.role === 'owner', 'the session works', 'high');
  check(!/passwordHash|hash"/.test(JSON.stringify(me)), '/auth/me exposes no password hash', 'high');
  const fixation = await post(`${API}/auth/login`, { username: ownerUser, password: ownerPass }, 'iris_session=attacker-chosen-value');
  check(
    !!sessionCookie(fixation) && !sessionCookie(fixation).includes('attacker-chosen-value'),
    'sign-in issues a fresh session id (no fixation)',
    'high',
  );
  const out = await post(`${API}/auth/logout`, {}, cookie);
  const after = json((await getA(`${API}/auth/me`, cookie)).text);
  check(out.status === 200 && !after.admin, 'logging out invalidates the session on the server (the old cookie stops working)', 'high');
  const forged = await getA(`${API}/auth/me`, 'iris_session=' + 'a'.repeat(43));
  check(!json(forged.text).admin, 'a forged session id is not accepted', 'high');

  session = sessionCookie(await post(`${API}/auth/login`, { username: ownerUser, password: ownerPass })).split(';')[0];
  const original = json((await getA(`${API}/admin/catalog`, session)).text).catalog;
  const MARK = 'xss-probe';
  const payloads = {
    name: `"><img src=x id=${MARK} onerror="window.__xss=1">`,
    summary: `</script><script>window.__xss=1</script><!--`,
    title: `<svg onload="window.__xss=1" id="${MARK}2">`,
    note: `<img src=x id="${MARK}3" onerror="window.__xss=1">&amp;'"`,
  };
  const slug = 'xss-probe-product';
  const catSlug = 'xss-probe-cat';
  const model = original.products[0];
  const cat = await post(
    `${API}/admin/categories`,
    { slug: catSlug, name: payloads.title, title: payloads.title, description: payloads.summary, image: model.image },
    session,
  );
  check(cat.status === 200, 'create a test category with hostile text', 'high', cat.text.slice(0, 200));
  const prod = await post(
    `${API}/admin/products`,
    {
      id: 'xss-probe-1',
      slug,
      sku: 'XSS-1',
      name: payloads.name,
      shortName: payloads.name,
      summary: payloads.summary,
      category: catSlug,
      metal: payloads.title,
      price: 7000,
      stock: 5,
      image: model.image,
    },
    session,
  );
  check(prod.status === 200, 'create a test product with hostile text', 'high', prod.text.slice(0, 200));

  let orderId = null;
  try {
    section('Active: stored XSS in server-rendered pages (SEO)');
    const page = await get(`/products/${slug}`);
    const t = page.text;
    check(page.status === 200, 'the hostile product page renders', 'low', page.status);
    check(
      !/<img src=x/.test(t) && !/<svg onload/.test(t) && !/onerror="window\.__xss/.test(t) && !/<script>window\.__xss/.test(t),
      'the hostile name does not break out of title/meta/og tags or the page markup',
      'high',
    );
    const ldBlocks = [...t.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    check(
      ldBlocks.length >= 2 && ldBlocks.every((b) => !/<\/script|<script|<!--/i.test(b)),
      'structured data cannot close the script tag or inject markup',
      'high',
    );
    check(
      ldBlocks.every((b) => {
        try {
          JSON.parse(b);
          return true;
        } catch {
          return false;
        }
      }),
      'structured data stays valid JSON with hostile text',
      'medium',
    );
    const catPage = await get(`/collections/${catSlug}`);
    check(!/<svg onload/.test(catPage.text) && !/<\/script><script>/.test(catPage.text), 'the hostile category page is escaped', 'high');
    const sitemap = (await get('/sitemap.xml')).text;
    check(/^<\?xml/.test(sitemap) && !/<script|onerror|<img|<svg/i.test(sitemap), 'sitemap.xml never reflects hostile text', 'medium');

    section('Active: stored XSS in the storefront and admin (browser)');
    const placed = await post(`${API}/orders`, {
      customer: { name: payloads.name.slice(0, 70), phone: '07705550123' },
      delivery: {
        governorate: 'بغداد',
        district: payloads.title.slice(0, 70),
        neighborhood: 'x',
        landmark: payloads.note.slice(0, 190),
        notes: payloads.note,
      },
      payment: 'cod',
      lines: [{ productId: 'xss-probe-1', qty: 1 }],
    });
    orderId = json(placed.text).order?.id ?? null;
    check(placed.status === 200 && orderId, 'place a test order with hostile text', 'medium', placed.text.slice(0, 200));

    const browser = await chromium.launch({ channel: process.env.E2E_BROWSER || 'msedge' });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar', ignoreHTTPSErrors: localCa });
    await ctx.addCookies([{ name: 'iris_session', value: session.split('=')[1], url: base }]);
    const dialogs = [];
    const visit = async (path, label, shown = true) => {
      const p = await ctx.newPage();
      p.on('dialog', async (d) => {
        dialogs.push(d.message());
        await d.dismiss();
      });
      await p.goto(base + path, { waitUntil: 'networkidle' });
      await p.waitForTimeout(500);
      const res = await p.evaluate(
        (m) => ({
          flag: window.__xss === 1,
          probe: !!document.querySelector(`[id^="${m}"]`),
          shown: /onerror|onload/.test(document.body.innerText),
        }),
        MARK,
      );
      check(!res.flag && !res.probe && dialogs.length === 0, `${label}: hostile text does not execute`, 'high', JSON.stringify(res));
      if (shown) check(res.shown, `${label}: the hostile text is visible literally (the check is live)`, 'low');
      await p.close();
    };
    await visit(`/products/${slug}`, 'product page');
    await visit(`/collections/${catSlug}`, 'category page');
    await visit('/search?q=xss', 'search', false);
    await visit('/admin/products', 'admin products');
    await visit('/admin/categories', 'admin categories');
    await visit('/admin/orders', 'admin orders');
    if (orderId) await visit(`/admin/orders/${orderId}`, 'admin order details');
    await ctx.close();
    await browser.close();

    section('Active: hostile uploads');
    const upload = async (name, bytes, type, kind = 'image', cookieValue = session) => {
      const boundary = '----iris' + Math.random().toString(16).slice(2);
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
        Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes),
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      return raw('POST', `${API}/admin/uploads?kind=${kind}`, {
        headers: {
          'X-Requested-With': 'iris',
          ...(cookieValue ? { Cookie: cookieValue } : {}),
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': body.length,
        },
        body,
      });
    };
    const urlOf = (r) => json(r.text).url ?? null;
    const php = await upload('shell.php', '<?php echo 1; ?>', 'application/x-php');
    check(php.status >= 400 && !urlOf(php), 'a PHP file is refused', 'high', php.text);
    const poly = await upload(
      'shell.php.jpg',
      Buffer.concat([Buffer.from('GIF89a'), Buffer.from('<?php system($_GET["c"]); ?>')]),
      'image/jpeg',
    );
    const pUrl = urlOf(poly);
    if (pUrl) {
      check(
        /\.(gif|jpg|png|webp)$/.test(pUrl) && !/\.php/i.test(pUrl),
        `a GIF/PHP polyglot is stored under a random safe name (${pUrl})`,
        'high',
      );
      const served = await get(pUrl);
      check(
        !/html|php|javascript/i.test(String(served.headers['content-type'] ?? '')) &&
          /nosniff/.test(String(served.headers['x-content-type-options'] ?? '')),
        'the uploaded file is served as an image with nosniff',
        'high',
        JSON.stringify(served.headers),
      );
      check(
        /sandbox|default-src 'none'/.test(String(served.headers['content-security-policy'] ?? '')),
        'uploaded files are served with a restrictive CSP',
        'medium',
        JSON.stringify(served.headers),
      );
    } else check(true, 'a GIF/PHP polyglot is refused', 'high');
    const svg = await upload('x.svg', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>', 'image/svg+xml');
    check(svg.status >= 400 && !urlOf(svg), 'SVG (can carry script) is refused', 'high', svg.text);
    const html = await upload('x.png', '<html><script>alert(1)</script></html>', 'image/png');
    check(html.status >= 400 && !urlOf(html), 'HTML named .png is refused (content is checked, not the name)', 'high', html.text);
    const traversal = await upload(
      '../../evil.png',
      Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'),
      'image/png',
    );
    check(
      !urlOf(traversal) || /^\/uploads\/\d{4}\/\d{2}\/[a-f0-9]{20}\.png$/.test(urlOf(traversal)),
      'a traversal file name never decides where the file is stored',
      'high',
      traversal.text,
    );
    const noAuth = await upload('a.png', 'x', 'image/png', 'image', '');
    check(noAuth.status === 401, `upload without signing in answers 401 (${noAuth.status})`, 'high');
  } finally {
    section('Clean-up');
    if (orderId) await send('PATCH', `${API}/admin/orders/${orderId}/status`, { status: 'cancelled' }, session);
    await send('DELETE', `${API}/admin/products/xss-probe-1`, undefined, session);
    await send('DELETE', `${API}/admin/categories/${catSlug}`, undefined, session);
    const now = json((await getA(`${API}/admin/catalog`, session)).text).catalog;
    check(
      !now.products.some((p) => p.slug === slug) && !now.categories.some((c) => c.slug === catSlug),
      'the test product and category were removed and the test order cancelled',
      'low',
    );
  }

  if (stack) {
    section('Active: login throttling');
    // unique user name: throttling must not lock the real owner out of this run
    let blocked = 0;
    let last = 0;
    for (let i = 0; i < 25; i++) {
      const r = await post(`${API}/auth/login`, { username: 'throttle-probe', password: `Wrong-${i}-pass-123` });
      last = r.status;
      if (r.status === 429) blocked += 1;
    }
    check(blocked > 0, `repeated failed logins get 429 (${blocked} of 25 blocked, last ${last})`, 'high');
    const retry = await post(`${API}/auth/login`, { username: 'throttle-probe', password: 'Wrong-again-123' });
    check(
      retry.status === 429 && !!retry.headers['retry-after'],
      'a blocked login says how long to wait (Retry-After)',
      'low',
      `${retry.status} ${retry.headers['retry-after']}`,
    );
  }
}

await stack?.stop();
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) {
  console.log('\nFailures:');
  for (const f of failures) console.log('  ' + f);
}
process.exit(fail ? 1 : 0);
