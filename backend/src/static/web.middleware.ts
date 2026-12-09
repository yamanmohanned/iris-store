import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { AppConfig } from '../config/app-config.js';
import { isHttps } from '../common/http.js';
import { BLOCKED_FILES, HSTS, NOINDEX_PATHS } from './page-headers.js';
import type { WebAssets } from './web-assets.service.js';

/** `/api/index.php?r=x/y` (the PHP URL the unchanged frontend calls) → `/api/x/y`. */
export function legacyApiRoute(req: Request, _res: Response, next: NextFunction) {
  const [pathname, search = ''] = req.url.split('?', 2);
  if (pathname !== '/api/index.php') return next();
  const params = new URLSearchParams(search);
  const r = (params.get('r') ?? '').replace(/^\/+|\/+$/g, '');
  params.delete('r');
  const rest = params.toString();
  let target: string;
  if (r === 'sitemap') target = '/sitemap.xml';
  else if (r === 'robots') target = '/robots.txt';
  else if (r === 'page') target = '/';
  else target = `/api/${/^[A-Za-z0-9/_-]+$/.test(r) ? r : '_unknown'}`;
  req.url = rest ? `${target}?${rest}` : target;
  next();
}

/**
 * Body types the shop never uses are refused before any route runs (the `.htaccess` gate of the PHP hosting package):
 * form-encoded bodies never, multipart only for the upload route and only with a session cookie present.
 * Keeps them out of the login/order throttles and the parser as well.
 */
export function bodyTypeGate(req: Request, res: Response, next: NextFunction) {
  if (req.method !== 'POST') return next();
  const type = String(req.headers['content-type'] ?? '');
  const form = /^\s*application\/x-www-form-urlencoded/i.test(type);
  const multipart = /^\s*multipart\//i.test(type);
  if (!form && !multipart) return next();
  const cookie = String(req.headers.cookie ?? '');
  if (form || req.path !== '/api/upload' || !/(^|;\s*)IRISADMIN=[A-Za-z0-9,-]{16,}/.test(cookie)) {
    res.status(403).json({ ok: false, error: 'نوع الطلب غير مسموح.' });
    return;
  }
  next();
}

/** Headers of every JSON response (PHP `iris_bootstrap`). */
export function apiHeaders(req: Request, res: Response, next: NextFunction) {
  if (req.path.startsWith('/api/')) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  next();
}

/** CSP + security headers for pages and static files; noindex on private paths; HSTS over HTTPS. */
export function pageSecurityHeaders(assets: WebAssets) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
    const index = await assets.index();
    if (index) for (const [k, v] of Object.entries(index.headers)) res.setHeader(k, v);
    if (isHttps(req)) res.setHeader('Strict-Transport-Security', HSTS);
    if (NOINDEX_PATHS.test(req.path)) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  };
}

const UPLOAD_KEY = /^\/uploads\/((?:\d{4}\/\d{2}|fonts)\/[a-f0-9]{20}\.(?:jpg|png|webp|gif|mp4|webm|woff2|woff|ttf|otf))$/;

/** `/uploads/...`: only files this app created (strict name pattern), served inert, with Range support for video. */
export function serveUploads(config: AppConfig) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/uploads/') && req.path !== '/uploads') return next();
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).end();
      return;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(req.path);
    } catch {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    const m = UPLOAD_KEY.exec(decoded);
    if (!m) {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    res.sendFile(
      path.join(config.uploadsDir, ...m[1].split('/')),
      {
        dotfiles: 'deny',
        headers: {
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
          // if an uploaded file is opened directly nothing in it can execute (uploads/.htaccess equivalent)
          'Content-Security-Policy': "default-src 'none'; sandbox",
        },
      },
      (err) => {
        if (err && !res.headersSent) res.status(404).type('text/plain').send('Not found');
      },
    );
  };
}

/** Backup/hidden files are never served from the web root. */
export function blockPrivateFiles(req: Request, res: Response, next: NextFunction) {
  if (!req.path.startsWith('/api/') && BLOCKED_FILES.test(req.path)) {
    res.status(404).type('text/plain').send('Not found');
    return;
  }
  next();
}

/** Cache policy of `.htaccess`: page shell revalidates, media/fonts 30 days, hashed bundles immutable. */
export function staticHeaders(res: Response, filePath: string) {
  const base = path.basename(filePath);
  if (base === 'index.html' || base === 'site.webmanifest') res.setHeader('Cache-Control', 'no-cache');
  else if (/[\\/]assets[\\/]/.test(filePath) && /\.(js|css|mjs)$/.test(base)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  else if (/\.(jpg|jpeg|png|webp|gif|svg|ico|woff2?|ttf|otf|mp4|webm|wasm|tflite)$/i.test(base)) res.setHeader('Cache-Control', 'public, max-age=2592000');
  else res.setHeader('Cache-Control', 'no-cache');
}

/** Routes the application renders itself; a same-named file in the web root (e.g. the fallback robots.txt) must never shadow them. */
const DYNAMIC_FILES = new Set(['/robots.txt', '/sitemap.xml']);

/** Static storefront files, with the dynamic SEO routes taking precedence (Apache's rewrites run before file serving). */
export function staticFiles(config: AppConfig) {
  const serve = express.static(config.webDir, { index: false, dotfiles: 'ignore', redirect: false, fallthrough: true, setHeaders: staticHeaders });
  return (req: Request, res: Response, next: NextFunction) => (DYNAMIC_FILES.has(req.path) ? next() : serve(req, res, next));
}
