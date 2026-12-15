/** يشغّل التطبيق كاملاً (كما في main.ts) على منفذ حر مقابل قاعدة بيانات حقيقية مفرغة. */
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createDb, replaceCatalog, starterCatalog, type Db } from '@iris/database';
import { appendFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inject } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { SmsService } from '../src/modules/sms/sms.service.js';
import { INSTAGRAM_FETCH } from '../src/modules/instagram/instagram.service.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));

export const SETUP_CODE = 'TEST-CODE';
export const OWNER = { username: 'owner', password: 'Test-Shop-Pass-91', name: 'مالك المتجر' };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export interface Reply {
  status: number;
  data: Json;
  headers: Headers;
}

export interface CallOptions {
  body?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
  /** false = بلا ترويسة X-Requested-With */
  csrf?: boolean;
}

/** متصفح مبسّط: يحفظ كوكي الجلسة، ويحدد عنوانه لاختبار حدود المعدل. */
export class Client {
  cookie = '';

  constructor(
    private readonly base: string,
    public ip = '10.0.0.1',
  ) {}

  async call(method: string, path: string, options: CallOptions = {}): Promise<Reply> {
    const url = path.startsWith('/uploads') ? `${this.base}${path}` : `${this.base}/api/v1${path}`;
    const headers: Record<string, string> = { Accept: 'application/json', 'X-Forwarded-For': this.ip, ...options.headers };
    if (options.csrf !== false) headers['X-Requested-With'] = 'iris';
    if (this.cookie) headers.Cookie = this.cookie;
    let body: RequestInit['body'] = options.form;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }
    const res = await fetch(url, { method, headers, body });
    for (const set of res.headers.getSetCookie()) {
      const match = /^iris_session=([^;]*)/.exec(set);
      if (match) this.cookie = match[1] ? `iris_session=${match[1]}` : '';
    }
    const data = (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : null;
    if (data === null) await res.arrayBuffer();
    // `IRIS_ROUTE_LOG=<file>`: every request is logged so scripts/qa/endpoint-coverage.mjs can prove each documented endpoint was exercised
    if (process.env.IRIS_ROUTE_LOG) {
      const unknownRoute = res.status === 404 && (data as { error?: string } | null)?.error === 'المسار غير موجود.';
      appendFileSync(
        process.env.IRIS_ROUTE_LOG,
        `${JSON.stringify({ method, path: path.split('?')[0], status: res.status, unknownRoute })}\n`,
      );
    }
    return { status: res.status, data, headers: res.headers };
  }

  get(path: string, options?: CallOptions) {
    return this.call('GET', path, options);
  }
  post(path: string, body?: unknown, options?: CallOptions) {
    return this.call('POST', path, { body, ...options });
  }
  put(path: string, body?: unknown) {
    return this.call('PUT', path, { body });
  }
  patch(path: string, body?: unknown) {
    return this.call('PATCH', path, { body });
  }
  delete(path: string) {
    return this.call('DELETE', path);
  }
  login(username: string, password: string) {
    return this.post('/auth/login', { username, password });
  }
}

export interface Store {
  app: NestExpressApplication;
  base: string;
  db: Db;
  uploadDir: string;
  /** الرسائل القصيرة التي «أُرسلت» (مزوّد وهمي) */
  sms: Array<{ to: string; text: string }>;
  client(ip?: string): Client;
  /** ينشئ حساب المالك برمز الإعداد ويعيد عميلاً مسجلاً. */
  owner(): Promise<Client>;
  close(): Promise<void>;
}

async function resetDatabase(db: Db): Promise<void> {
  const tables = await db.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  await db.$executeRawUnsafe('ALTER SEQUENCE orders_id_seq RESTART WITH 1055');
}

export async function startStore(options: { env?: Record<string, string>; instagram?: typeof fetch } = {}): Promise<Store> {
  const url = inject('databaseUrl');
  await mkdir(join(root, '.data'), { recursive: true });
  const uploadDir = await mkdtemp(join(root, '.data', 'test-uploads-'));
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: url,
    APP_SECRET: 'integration-tests-secret-0123456789abcdef',
    UPLOAD_DIR: uploadDir,
    TRUST_PROXY: '1',
    LOG_LEVEL: 'silent',
    THROTTLE_LIMIT: '100000',
    OWNER_SETUP_CODE: SETUP_CODE,
    SITE_URL: '',
    ALLOWED_ORIGINS: '',
    SMTP_HOST: '',
    NOTIFY_EMAIL: '',
    ...options.env,
  });

  const db = createDb(url);
  await resetDatabase(db);
  await db.$transaction((tx) => replaceCatalog(tx, starterCatalog()), { timeout: 60_000 });

  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (options.instagram) builder.overrideProvider(INSTAGRAM_FETCH).useValue(options.instagram);
  const sms: Array<{ to: string; text: string }> = [];
  builder.overrideProvider(SmsService).useValue({
    configured: true,
    send: (to: string, text: string) => {
      sms.push({ to, text });
      return Promise.resolve(true);
    },
  });
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false, logger: false });
  configureApp(app);
  await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;

  return {
    app,
    base,
    db,
    uploadDir,
    sms,
    client: (ip) => new Client(base, ip),
    async owner() {
      const client = new Client(base, '10.9.9.9');
      const reply = await client.post('/setup', { code: SETUP_CODE, ...OWNER });
      if (reply.status !== 200 && reply.status !== 201)
        throw new Error(`owner setup failed: ${reply.status} ${JSON.stringify(reply.data)}`);
      return client;
    },
    async close() {
      await app.close();
      await db.$disconnect();
      await rm(uploadDir, { recursive: true, force: true });
    },
  };
}

export const staffInput = (username: string, password: string, permissions: Record<string, string>) => ({
  username,
  name: `موظف ${username}`,
  title: 'فريق العمل',
  password,
  permissions: { orders: 'none', products: 'none', categories: 'none', settings: 'none', ...permissions },
  active: true,
});

export const orderBody = (productId: string, phone: string, extra: Record<string, unknown> = {}) => ({
  customer: { name: 'زبونة تجريبية', phone },
  delivery: { governorate: 'بغداد', district: 'الكرادة', neighborhood: 'حي', landmark: 'قرب الجسر' },
  payment: 'cod',
  lines: [{ productId, qty: 1 }],
  ...extra,
});
