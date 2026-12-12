/**
 * تشغيل المتجر محلياً بأمر واحد: PostgreSQL محلي (إن لم يُحدَّد DATABASE_URL)، الترحيلات والبيانات
 * الافتتاحية، ثم خادم NestJS وواجهة Next.js.
 *
 *   pnpm dev                          وضع التطوير (يعيد البناء عند كل تغيير)
 *   node scripts/dev.mjs --built      يشغّل ناتج `pnpm build` كما في الإنتاج
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const built = process.argv.includes('--built');
dotenv.config({ path: join(root, '.env'), quiet: true });
const env = { ...process.env };
// أدوات المشروع (tsx لبذر البيانات) حتى عند التشغيل دون pnpm
const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
env[pathKey] = `${join(root, 'node_modules', '.bin')}${delimiter}${env[pathKey] ?? ''}`;

const listening = (port) =>
  new Promise((done) => {
    const socket = connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.end();
      done(true);
    });
    socket.once('error', () => done(false));
  });

let database;
if (!env.DATABASE_URL) {
  const port = Number(env.PG_PORT || 5439);
  env.DATABASE_URL = `postgresql://iris:iris-local-only@127.0.0.1:${port}/iris`;
  if (!(await listening(port))) {
    const { startPostgres } = await import('./dev-postgres.mjs');
    database = await startPostgres({ port });
  }
}

// سر محلي ثابت بين مرات التشغيل (للتطوير فقط؛ الإنتاج يأخذ APP_SECRET من البيئة)
if (!env.APP_SECRET) {
  const file = join(root, '.data', 'dev-secret');
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, randomBytes(32).toString('hex'));
  }
  env.APP_SECRET = readFileSync(file, 'utf8').trim();
}
env.UPLOAD_DIR = resolve(root, env.UPLOAD_DIR || '.data/uploads');
env.API_PORT ||= '4000';
env.API_INTERNAL_URL ||= `http://127.0.0.1:${env.API_PORT}`;
const webPort = env.WEB_PORT || '3000';
env.SITE_URL ||= '';
// المتصفح يرسل Origin الواجهة؛ الخادم يقبله لأنه نفس المضيف عبر الوسيط
env.ALLOWED_ORIGINS ||= `http://localhost:${webPort},http://127.0.0.1:${webPort}`;
env.NEXT_TELEMETRY_DISABLED = '1';

const run = (args, cwd = root) => {
  const result = spawnSync(process.execPath, args, { cwd, env, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
};
const bin = (pkg, file, from = root) => join(from, 'node_modules', pkg, file);

run([bin('prisma', 'build/index.js'), 'migrate', 'deploy']);
run([bin('prisma', 'build/index.js'), 'db', 'seed']);

const web = join(root, 'apps', 'web');
const api = built
  ? spawn(process.execPath, ['--enable-source-maps', 'dist/main.js'], { cwd: join(root, 'apps', 'api'), env, stdio: 'inherit' })
  : spawn(process.execPath, [join(root, 'scripts', 'watch-api.mjs')], { cwd: root, env, stdio: 'inherit' });

// الواجهة ترسم من الكتالوج: تبدأ بعد أن يصير الخادم جاهزاً (أول بناء في وضع التطوير قد يطول)
const deadline = Date.now() + 120_000;
while (
  !(await fetch(`${env.API_INTERNAL_URL}/api/v1/health/ready`).then(
    (r) => r.ok,
    () => false,
  ))
) {
  if (api.exitCode !== null || Date.now() > deadline) {
    console.error('The API did not become ready.');
    await database?.stop();
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 500));
}

const children = [
  api,
  spawn(process.execPath, [bin('next', 'dist/bin/next', web), built ? 'start' : 'dev', '--port', webPort], {
    cwd: web,
    env,
    stdio: 'inherit',
  }),
];

let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  await database?.stop();
  process.exit(code);
}
for (const child of children) child.on('exit', (code) => void stop(code ?? 0));
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
