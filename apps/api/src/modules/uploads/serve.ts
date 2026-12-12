import express, { type NextFunction, type Request, type Response, Router } from 'express';
import { UPLOAD_KEY } from './sniff.js';

/** يقدّم الملفات المرفوعة (مع Range للفيديو). أسماء عشوائية فقط، ولا يُنفَّذ شيء داخلها. */
export function serveUploads(dir: string): Router {
  const router = Router();
  router.use((req: Request, res: Response, next: NextFunction) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || !UPLOAD_KEY.test(req.path)) {
      res.status(404).json({ ok: false, error: 'المسار غير موجود.' });
      return;
    }
    next();
  });
  router.use(
    express.static(dir, {
      index: false,
      redirect: false,
      dotfiles: 'deny',
      fallthrough: true,
      immutable: true,
      maxAge: '365d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        // لو فُتح ملف مرفوع مباشرة فلا يُنفَّذ فيه شيء
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      },
    }),
  );
  router.use((_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: 'المسار غير موجود.' });
  });
  return router;
}
