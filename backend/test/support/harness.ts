import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createApp } from '../../src/app.factory.js';
import { loadConfig, type AppConfig } from '../../src/config/app-config.js';
import type { FetchLike } from '../../src/instagram/http-client.js';

process.env.NODE_ENV = 'test';

export const OWNER = 'owner';
export const OWNER_PASS = 'Garnet-Sky-71';
/** Fixture password for staff accounts created in tests (temp directories only; never a real credential). */
export const STAFF_PASS = 'Maple-Door-4821';
export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

export const INDEX_HTML = `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <title>Old title</title>
    <meta name="description" content="old" />
    <meta property="og:title" content="old" />
    <script>window.__boot = 1;</script>
  </head>
  <body><div id="root"></div><noscript>enable js</noscript><script type="module" src="/assets/app.js"></script></body>
</html>
`;

/** 1×1 PNG, tiny JPEG/WEBP/GIF headers and friends — real signatures for upload tests. */
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
export const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
export const MP4 = Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);
export const WOFF2 = Buffer.from([0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
/** Starts like a JPEG but is not decodable. */
export const FAKE_JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1]);
export const big = (head: Buffer, size: number) => Buffer.concat([head, Buffer.alloc(size - head.length)]);

export interface Harness {
  app: NestExpressApplication;
  config: AppConfig;
  root: string;
  server: ReturnType<NestExpressApplication['getHttpServer']>;
  close(): Promise<void>;
}

export interface StartOptions {
  config?: Partial<AppConfig>;
  env?: NodeJS.ProcessEnv;
  fetch?: FetchLike;
  /** Pre-populate the data directory before the app starts. */
  seedData?: (dataDir: string) => void;
  /** Use this directory as the web root instead of the tiny fixture. */
  webDir?: string;
}

export async function startApp(opts: StartOptions = {}): Promise<Harness> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-test-'));
  const dataDir = path.join(root, 'data');
  const uploadsDir = path.join(root, 'uploads');
  const webDir = opts.webDir ?? path.join(root, 'web');
  fs.mkdirSync(dataDir, { recursive: true });
  if (!opts.webDir) {
    fs.mkdirSync(path.join(webDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(webDir, 'index.html'), INDEX_HTML);
    fs.writeFileSync(path.join(webDir, 'assets', 'app-abc123.js'), 'console.log(1)');
    fs.writeFileSync(path.join(webDir, 'secret.bak'), 'nope');
    fs.writeFileSync(path.join(webDir, 'notes.md'), 'nope');
    fs.writeFileSync(path.join(webDir, '.env'), 'SECRET=1');
    fs.writeFileSync(path.join(webDir, 'logo.png'), PNG);
    // Static fallbacks that must NOT shadow the generated routes (as in dist/robots.txt of the real build).
    fs.writeFileSync(path.join(webDir, 'robots.txt'), 'STATIC FALLBACK ROBOTS');
    fs.writeFileSync(path.join(webDir, 'sitemap.xml'), '<static-fallback/>');
    fs.writeFileSync(path.join(webDir, 'assets', 'big-abc123.js'), 'console.log("' + 'x'.repeat(5000) + '");');
  }
  opts.seedData?.(dataDir);
  const config: AppConfig = {
    ...loadConfig({
      IRIS_DATA_DIR: dataDir,
      IRIS_UPLOADS_DIR: uploadsDir,
      IRIS_WEB_DIR: webDir,
      IRIS_ADMIN_PASSWORD: OWNER_PASS,
      IRIS_TRUSTED_IP_HEADER: 'x-test-ip',
      IRIS_BCRYPT_COST: '4',
      ...opts.env,
    }),
    ...opts.config,
  };
  const app = await createApp(config, { fetch: opts.fetch, logRequests: false });
  await app.init();
  return {
    app,
    config,
    root,
    server: app.getHttpServer(),
    async close() {
      await app.close();
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

export interface CallOptions {
  body?: unknown;
  raw?: string;
  form?: { field?: string; buffer: Buffer; filename?: string; contentType?: string };
  query?: Record<string, string>;
  /** Send the X-Requested-With: iris header (default true). */
  header?: boolean;
  headers?: Record<string, string>;
  /** Use the clean `/api/<route>` URL instead of the PHP-style `/api/index.php?r=<route>`. */
  clean?: boolean;
}

/** A browser-like client: keeps the session cookie, speaks the same URLs as the frontend. */
export class Client {
  cookie = '';
  constructor(
    private readonly h: Harness,
    public ip = '10.0.0.1',
  ) {}

  async call(method: 'GET' | 'POST', route: string, o: CallOptions = {}) {
    const q = new URLSearchParams(o.query ?? {});
    const url = o.raw ?? (o.clean ? `/api/${route}${q.size ? `?${q}` : ''}` : `/api/index.php?${new URLSearchParams({ r: route, ...o.query })}`);
    let req = request(this.h.server)[method === 'GET' ? 'get' : 'post'](url);
    req = req.set('Accept', 'application/json').set('X-Test-IP', this.ip);
    if (o.header !== false) req = req.set('X-Requested-With', 'iris');
    if (this.cookie) req = req.set('Cookie', this.cookie);
    for (const [k, v] of Object.entries(o.headers ?? {})) req = req.set(k, v);
    let res: request.Response;
    if (o.form) res = await req.attach(o.form.field ?? 'file', o.form.buffer, { filename: o.form.filename ?? 'f.bin', contentType: o.form.contentType });
    else if (o.body !== undefined) res = await req.set('Content-Type', 'application/json').send(typeof o.body === 'string' ? o.body : JSON.stringify(o.body));
    else res = await req;
    for (const set of (res.headers['set-cookie'] as unknown as string[] | undefined) ?? []) {
      const m = /^IRISADMIN=([^;]*)/.exec(set);
      if (m) this.cookie = m[1] ? `IRISADMIN=${m[1]}` : '';
    }
    return { status: res.status, data: res.body as Record<string, any>, res, text: res.text }; // eslint-disable-line @typescript-eslint/no-explicit-any
  }

  login(username = OWNER, password = OWNER_PASS) {
    return this.call('POST', 'auth/login', { body: { username, password } });
  }
}

export const validCustomer = {
  customer: { name: 'نور علي', phone: '07701234567' },
  delivery: { governorate: 'بغداد', district: 'الكرادة', neighborhood: 'الحي', landmark: 'قرب الجسر' },
};
