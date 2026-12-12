/**
 * PostgreSQL محلي للتطوير والاختبار بلا Docker (ملفات PostgreSQL الرسمية عبر npm).
 *   pnpm db:dev                 — يشغّل الخادم ويبقيه حتى Ctrl+C
 * الإنتاج وDocker Compose يستخدمان صورة postgres الرسمية، لا هذا الملف.
 */
import { execFile } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

/**
 * على ويندوز تقتل المكتبة العملية بالقوة فتبقى عمليات PostgreSQL 18 الفرعية (io_worker) حية وتحجز المنفذ؛
 * pg_ctl يوقف الخادم بشكل نظيف. على لينكس وماك إيقاف المكتبة (SIGINT) نظيف أصلاً.
 */
async function stopServer(pg, dir) {
  if (process.platform === 'win32') {
    // حزمة ملفات ويندوز تُحل من مجلد المكتبة نفسها (تعتمد عليها هي لا مشروعنا)
    const library = createRequire(realpathSync(join(root, 'node_modules', 'embedded-postgres', 'package.json')));
    const { pg_ctl } = await import(pathToFileURL(library.resolve('@embedded-postgres/windows-x64')).href);
    const stopped = await promisify(execFile)(pg_ctl, ['stop', '-D', dir, '-m', 'fast', '-w']).then(
      () => true,
      () => false,
    );
    // العملية انتهت: تُنسى حتى لا تنتظرها المكتبة (وخطّاف الخروج فيها) إلى الأبد
    if (stopped) pg.process = undefined;
  }
  await pg.stop();
}

export async function startPostgres({
  dir = process.env.PG_DATA_DIR || join(root, '.data', 'postgres'),
  port = Number(process.env.PG_PORT || 5439),
  databases = ['iris'],
  persistent = true,
} = {}) {
  const lastError = [];
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    user: 'iris',
    password: 'iris-local-only',
    port,
    persistent,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {},
    onError: (message) => lastError.push(String(message)),
  });
  if (!existsSync(join(dir, 'PG_VERSION'))) await pg.initialise();
  try {
    await pg.start();
  } catch (e) {
    throw new Error(`PostgreSQL did not start on port ${port}. ${lastError.slice(-5).join(' ')}`, { cause: e });
  }
  for (const name of databases) {
    await pg.createDatabase(name).catch((e) => {
      if (!/already exists/.test(String(e?.message))) throw e;
    });
  }
  const url = (name = databases[0]) => `postgresql://iris:iris-local-only@127.0.0.1:${port}/${name}`;
  const stop = async () => {
    await stopServer(pg, dir);
    if (!persistent) await rm(dir, { recursive: true, force: true });
  };
  return { pg, url, stop };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await startPostgres();
  console.log(`PostgreSQL ready: ${server.url()}`);
  const stop = async () => {
    await server.stop();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
