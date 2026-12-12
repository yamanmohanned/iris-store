/** `prisma db seed` / `pnpm db:seed`: the same idempotent seeding the production deployment runs (apps/api/src/cli/seed.ts). */
import { createDb, seedStarterCatalog } from '@iris/database';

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
