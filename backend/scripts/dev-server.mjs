#!/usr/bin/env node
/**
 * Local server for manual checks and the browser flows (NOT for production):
 *   node scripts/dev-server.mjs            → http://127.0.0.1:3100, data in ./storage-dev
 *   IRIS_IG_FAKE=1 node scripts/dev-server.mjs   → fake Instagram (fixture from scripts/qa/fixtures/instagram.json)
 * Requires `npm run build` in backend/ first, and the frontend built into ../dist.
 */
import 'reflect-metadata';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const backend = path.resolve(here, '..');
const repo = path.resolve(backend, '..');
const env = process.env;
env.IRIS_DATA_DIR ??= path.join(backend, 'storage-dev', 'data');
env.IRIS_UPLOADS_DIR ??= path.join(backend, 'storage-dev', 'uploads');
env.IRIS_WEB_DIR ??= path.join(repo, 'dist');
env.IRIS_ADMIN_PASSWORD ??= 'Iris-Dev-2026-x';
env.PORT ??= '3100';

const { loadConfig } = await import('../dist/src/config/app-config.js');
const { createApp } = await import('../dist/src/app.factory.js');
const config = loadConfig(env);

let options = {};
let rewrite = null;
if (env.IRIS_IG_FAKE === '1') {
  const { fakeInstagram } = await import('../dist/test/support/fake-instagram.js');
  const fake = fakeInstagram(repo);
  options = { fetch: fake.fetch };
  rewrite = fake.rewritePreviews;
}

const app = await createApp(config, options);
if (rewrite) {
  // register before routes are bound: preview URLs in /api/instagram/media point at local files
  app.use((req, res, next) => {
    if (req.path === '/api/instagram/media') {
      const send = res.send.bind(res);
      res.send = (body) => send(typeof body === 'string' ? rewrite(body) : body);
    }
    next();
  });
}
await app.listen(config.port, config.host);
console.log(`dev server on http://${config.host}:${config.port}  (admin: ${config.admin.username} / ${env.IRIS_ADMIN_PASSWORD})`);
