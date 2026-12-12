import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor, StreamableFile } from '@nestjs/common';
import { map, type Observable } from 'rxjs';

/** يضيف ok: true لكل رد JSON ناجح (نفس شكل واجهة المتجر). */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((data) => {
        if (data instanceof StreamableFile) return data;
        return { ok: true, ...(data && typeof data === 'object' ? (data as object) : {}) };
      }),
    );
  }
}
