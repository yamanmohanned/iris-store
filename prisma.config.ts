import { defineConfig } from 'prisma/config';

// .env for local work; in containers the variables come from the environment and there is no file
try {
  process.loadEnvFile();
} catch {
  /* no .env file */
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // `prisma generate` لا يحتاج قاعدة بيانات
    url: process.env.DATABASE_URL ?? 'postgresql://invalid',
  },
});
