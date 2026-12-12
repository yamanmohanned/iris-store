import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { DomainError } from '@iris/shared';
import type { Request } from 'express';
import { ENV, type Env } from '../config/config.module.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

const hostOf = (value: string | undefined): string | null => {
  if (!value) return null;
  try {
    return new URL(value.includes('://') ? value : `http://${value}`).hostname.toLowerCase();
  } catch {
    return null;
  }
};

/**
 * حماية CSRF لكل طلب يغيّر شيئاً: ترويسة مخصصة لا يرسلها نموذج من موقع آخر، ومصدر (Origin) من نفس المتجر.
 * (إضافة إلى كوكي الجلسة SameSite=Strict.)
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE.has(req.method)) return true;
    if (req.headers['x-requested-with'] !== 'iris' || !this.originAllowed(req)) throw new DomainError('طلب غير مسموح.', 403);
    return true;
  }

  private originAllowed(req: Request): boolean {
    const origin = req.headers.origin;
    if (!origin) return true; // طلبات غير المتصفح (أو نفس المصدر في متصفحات قديمة)
    const from = hostOf(origin);
    if (!from) return false;
    const forwarded =
      this.env.TRUST_PROXY > 0
        ? String(req.headers['x-forwarded-host'] ?? '')
            .split(',')[0]
            .trim()
        : '';
    const allowed = [req.headers.host, forwarded, this.env.SITE_URL, ...this.env.ALLOWED_ORIGINS].map(hostOf);
    return allowed.includes(from);
  }
}
