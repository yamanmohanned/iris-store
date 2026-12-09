import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { WebAssets } from '../static/web-assets.service.js';
import { NO_SPA_FALLBACK } from '../static/page-headers.js';
import { Fail } from './fail.js';
import type { Req, Res } from './http.js';

const GENERIC: Record<number, string> = {
  400: 'صيغة البيانات غير صحيحة.',
  403: 'طلب غير مسموح.',
  404: 'المسار غير موجود.',
  405: 'المسار غير موجود.',
  413: 'حجم البيانات المرسلة كبير جداً.',
};

/**
 * One error format for the whole API: `{ok:false,error:"<Arabic message>"}` (PHP `iris_fail`).
 * Unknown GET pages (not /api, /uploads, /assets…) get the single-page app, like the `.htaccess` fallback.
 * Unexpected errors are logged and never leak details.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger('Error');

  constructor(private readonly web: WebAssets) {}

  async catch(exception: unknown, host: ArgumentsHost): Promise<void> {
    const http = host.switchToHttp();
    const req = http.getRequest<Req>();
    const res = http.getResponse<Res>();
    if (res.headersSent) return;

    let status = 500;
    let message = 'حدث خطأ غير متوقع في الخادم.';
    if (exception instanceof Fail) {
      status = exception.status;
      message = exception.message;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      message = GENERIC[status] ?? 'طلب غير صالح.';
      if (req.path.startsWith('/api/upload') && status >= 400 && status < 500) {
        // multipart problems: same wording PHP used for oversize / unreadable uploads
        message = status === 413 ? 'حجم الملف أكبر مما تسمح به الاستضافة.' : 'تعذر رفع الملف.';
        status = 400;
      }
      if (status === 404 && (req.method === 'GET' || req.method === 'HEAD') && !req.path.startsWith('/api') && !NO_SPA_FALLBACK.test(req.path)) {
        const index = await this.web.index();
        if (index) {
          res.status(200).type('html').send(index.html);
          return;
        }
      }
    } else {
      this.log.error(exception instanceof Error ? `${exception.message}\n${exception.stack}` : String(exception));
    }
    res.status(status).json({ ok: false, error: message });
  }
}
