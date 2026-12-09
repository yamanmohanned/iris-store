import compression from 'compression';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule, type AppOptions } from './app.module.js';
import { requestLogger } from './common/request-logger.js';
import type { AppConfig } from './config/app-config.js';
import { blockPrivateFiles, apiHeaders, bodyTypeGate, legacyApiRoute, pageSecurityHeaders, serveUploads, staticFiles } from './static/web.middleware.js';
import { WebAssets } from './static/web-assets.service.js';

/** Builds the Nest application with the same HTTP behaviour as the PHP site + Apache rules. Used by main.ts and tests. */
export async function createApp(config: AppConfig, options: AppOptions & { logRequests?: boolean } = {}): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config, { fetch: options.fetch }), {
    bodyParser: false, // bodies are read per route with PHP's limits (4 MiB panel, 64 KiB public)
    logger: process.env.NODE_ENV === 'test' ? false : ['error', 'warn', 'log'],
  });
  const web = app.get(WebAssets);

  app.disable('x-powered-by');
  if (options.logRequests ?? process.env.NODE_ENV !== 'test') app.use(requestLogger());
  app.use(compression()); // Apache's mod_deflate: JS, CSS, HTML, JSON, SVG, XML
  app.use(legacyApiRoute);
  app.use(bodyTypeGate);
  app.use(apiHeaders);
  app.use(pageSecurityHeaders(web));
  app.use(serveUploads(config));
  app.use(blockPrivateFiles);
  app.use(staticFiles(config));
  app.enableShutdownHooks();
  return app;
}
