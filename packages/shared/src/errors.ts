/** خطأ قاعدة عمل برسالة عربية تُعرض للمستخدم، مع رمز HTTP المناسب. */
export class DomainError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    /** seconds until a throttled (429) request may be retried; sent as Retry-After */
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export function fail(message: string, status = 400): never {
  throw new DomainError(message, status);
}
