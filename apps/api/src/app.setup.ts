/** تهيئة HTTP المشتركة بين التشغيل والاختبارات: الترويسات، حدود الأجسام، الملفات المرفوعة، التوثيق. */
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { describeError } from './common/errors.filter.js';
import { ENV, type Env } from './config/config.module.js';
import { openApiSchemas } from './openapi.js';
import { serveUploads } from './modules/uploads/serve.js';

export const API_PREFIX = 'api/v1';
const PUBLIC_BODY = '64kb';
const ADMIN_BODY = '4mb';
const MAX_DEPTH = 32;

function tooDeep(value: unknown, depth = 0): boolean {
  if (!value || typeof value !== 'object') return false;
  if (depth >= MAX_DEPTH) return true;
  return Object.values(value).some((v) => tooDeep(v, depth + 1));
}

export function configureApp(app: NestExpressApplication): void {
  const env = app.get<Env>(ENV);
  app.set('trust proxy', env.TRUST_PROXY);
  app.set('query parser', 'simple');
  app.disable('x-powered-by');

  const strict = helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { 'default-src': ["'none'"], 'frame-ancestors': ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'same-origin' },
    xFrameOptions: { action: 'deny' },
  });
  const docs = helmet({
    contentSecurityPolicy: {
      directives: {
        'script-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:'],
        'style-src': ["'self'", "'unsafe-inline'"],
      },
    },
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    (env.apiDocs && req.path.startsWith(`/${API_PREFIX}/docs`) ? docs : strict)(req, res, next);
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith(`/${API_PREFIX}`)) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
  });

  app.use('/uploads', serveUploads(env.uploadDir));
  app.use(cookieParser());
  // لوحة الإدارة ترسل كتالوجاً أكبر من طلبات الزوار
  app.use(`/${API_PREFIX}/admin`, express.json({ limit: ADMIN_BODY }));
  app.use(express.json({ limit: PUBLIC_BODY }));
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (!err) return next();
    const { status, message } = describeError(err);
    res.status(status).json({ ok: false, error: message });
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (tooDeep(req.body)) res.status(400).json({ ok: false, error: 'صيغة البيانات غير صحيحة.' });
    else next();
  });

  if (env.ALLOWED_ORIGINS.length) {
    app.enableCors({ origin: env.ALLOWED_ORIGINS, credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] });
  }
  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();
  if (env.apiDocs) setupDocs(app);
}

export function buildOpenApi(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('IRIS Store API')
    .setDescription(
      'واجهة متجر آيريس. كل رد { ok: true, … } أو { ok: false, error }. الطلبات المغيِّرة تتطلب ترويسة X-Requested-With: iris من نفس المصدر. مسارات /admin تتطلب كوكي الجلسة.',
    )
    .setVersion('1')
    .addCookieAuth('iris_session')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  document.components = {
    ...document.components,
    schemas: { ...document.components?.schemas, ...(openApiSchemas as object) },
  };
  return document;
}

function setupDocs(app: INestApplication): void {
  SwaggerModule.setup(`${API_PREFIX}/docs`, app, () => buildOpenApi(app), { jsonDocumentUrl: `${API_PREFIX}/docs/openapi.json` });
}
