/**
 * قاعدة بيانات PostgreSQL حقيقية للاختبارات: TEST_DATABASE_URL إن وُجد (CI)، وإلا خادم مؤقت يُحذف بعدها.
 * تُطبَّق عليها ترحيلات Prisma نفسها المستخدمة في الإنتاج.
 */
import { execSync } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  interface ProvidedContext {
    databaseUrl: string;
  }
}

const root = fileURLToPath(new URL('../../../', import.meta.url));

export default async function setup(project: TestProject) {
  let url = process.env.TEST_DATABASE_URL;
  let stop: () => Promise<void> = async () => {};
  if (url) {
    // الاختبارات تفرغ كل الجداول: لا تعمل إلا على قاعدة اسمها للاختبار
    if (!/test/i.test(new URL(url).pathname)) throw new Error('TEST_DATABASE_URL must name a database containing "test".');
  } else {
    const dir = join(root, '.data', 'postgres-test');
    await rm(dir, { recursive: true, force: true });
    const { startPostgres } = await import(pathToFileURL(join(root, 'scripts', 'dev-postgres.mjs')).href);
    const server = await startPostgres({
      dir,
      port: Number(process.env.PG_TEST_PORT || 5440),
      databases: ['iris_test'],
      persistent: false,
    });
    url = server.url('iris_test') as string;
    stop = server.stop;
  }
  execSync('npx prisma migrate deploy', { cwd: root, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  project.provide('databaseUrl', url);
  return stop;
}
