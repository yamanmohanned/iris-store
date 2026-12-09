import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { createApp } from './app.factory.js';
import { loadConfig } from './config/app-config.js';

async function bootstrap() {
  const config = loadConfig();
  const app = await createApp(config);
  await app.listen(config.port, config.host);
  const log = new Logger('Bootstrap');
  log.log(`Iris Store backend listening on http://${config.host}:${config.port}`);
  log.log(`data: ${config.dataDir} · uploads: ${config.uploadsDir} · web: ${config.webDir}`);
  if (!config.siteUrl) log.warn('IRIS_SITE_URL is not set: search engines are blocked on purpose until the real domain is configured.');
  if (!config.admin.password) log.warn('IRIS_ADMIN_PASSWORD is not set: nobody can sign in to the admin panel until it is configured.');
}

bootstrap().catch((e) => {
  // Configuration errors are reported plainly (no stack) so the cause is obvious in the hosting panel's log.
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
