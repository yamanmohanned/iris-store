import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@iris/database';
import { DomainError } from '@iris/shared';
import type { Request, Response } from 'express';

export interface ErrorBody {
  ok: false;
  error: string;
}

const GENERIC = 'حدث خطأ في الخادم. حاول مجدداً.';

/** كل خطأ يخرج بالشكل { ok: false, error: "رسالة عربية" }، ولا تتسرب تفاصيل داخلية. */
export function describeError(exception: unknown): { status: number; message: string } {
  if (exception instanceof DomainError) return { status: exception.status, message: exception.message };
  if (exception instanceof ThrottlerException) return { status: 429, message: 'طلبات كثيرة. حاول بعد قليل.' };

  const raw = exception as { type?: string; status?: number; code?: string };
  if (raw?.type === 'entity.too.large') return { status: 413, message: 'حجم البيانات المرسلة كبير جداً.' };
  if (raw?.type === 'entity.parse.failed') return { status: 400, message: 'صيغة البيانات غير صحيحة.' };
  if (raw?.code === 'LIMIT_FILE_SIZE') return { status: 413, message: 'حجم الملف أكبر من المسموح.' };

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    if (status === 404) return { status, message: 'المسار غير موجود.' };
    if (status === 413) return { status, message: 'حجم الملف أكبر من المسموح.' };
    if (status < 500) return { status, message: 'طلب غير صالح.' };
    return { status, message: GENERIC };
  }
  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    if (exception.code === 'P2002') return { status: 409, message: 'القيمة مستخدمة من قبل. حدّث الصفحة وحاول مجدداً.' };
    if (exception.code === 'P2025') return { status: 404, message: 'العنصر غير موجود. حدّث الصفحة.' };
    if (exception.code === 'P2003') return { status: 409, message: 'العنصر مرتبط ببيانات أخرى. حدّث الصفحة وحاول مجدداً.' };
  }
  return { status: 500, message: GENERIC };
}

@Catch()
export class ErrorsFilter implements ExceptionFilter {
  private readonly log = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const req = host.switchToHttp().getRequest<Request>();
    const { status, message } = describeError(exception);
    if (status >= 500 && !(exception instanceof DomainError)) {
      this.log.error({ err: exception, method: req.method, path: req.path }, 'Unhandled error');
    }
    if (res.headersSent) return;
    if (status === 429)
      res.setHeader('Retry-After', String(exception instanceof DomainError && exception.retryAfter ? exception.retryAfter : 60));
    res.status(status).json({ ok: false, error: message } satisfies ErrorBody);
  }
}
