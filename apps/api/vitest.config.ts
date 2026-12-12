import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // NestJS needs decorator metadata, which SWC emits
  oxc: false,
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    // all files share one PostgreSQL database
    fileParallelism: false,
    testTimeout: 90_000,
    hookTimeout: 180_000,
  },
});
