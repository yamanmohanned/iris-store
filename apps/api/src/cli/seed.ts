/**
 * يُشغَّل مرة عند كل نشر بعد الترحيلات: يضع المحتوى الافتتاحي في قاعدة بيانات جديدة، ولا يمس متجراً فيه بيانات.
 *   node apps/api/dist/cli/seed.js
 */
import { createDb, seedStarterCatalog } from '@iris/database';

// optional .env in the working directory (local runs); containers pass real environment variables
try {
  process.loadEnvFile();
} catch {
  /* no .env file */
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const db = createDb(url);
try {
  console.log((await seedStarterCatalog(db)) ? 'Seeded the starter catalog.' : 'Database already has content; nothing to seed.');
} finally {
  await db.$disconnect();
}
