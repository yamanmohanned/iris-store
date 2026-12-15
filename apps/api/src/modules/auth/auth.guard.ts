import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { allows, DomainError } from '@iris/shared';
import type { Request } from 'express';
import { CAN_KEY, OWNER_KEY, PASSWORD_CHANGE_KEY, PUBLIC_KEY, type Requirement } from './access.js';
import { SessionService, type Actor } from './sessions.js';

export const SESSION_EXPIRED = 'انتهت الجلسة. يرجى تسجيل الدخول من جديد.';
export const MUST_CHANGE_PASSWORD = 'يجب تعيين كلمة مرور جديدة قبل المتابعة.';
export const FORBIDDEN = 'لا تملك صلاحية لهذا الإجراء. اطلبها من مالك المتجر.';

/** الرفض هو الأصل: مسار بلا Public يتطلب جلسة، وصلاحياته تُقرأ من قاعدة البيانات في كل طلب. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;
    const req = context.switchToHttp().getRequest<Request & { admin?: Actor }>();
    const actor = await this.sessions.actor(req);
    if (!actor) throw new DomainError(SESSION_EXPIRED, 401);
    req.admin = actor;
    // حساب بكلمة مرور أولية: كل مسار إدارة محظور حتى تُغيَّر (يُفرض هنا على الخادم لا في الواجهة فقط)
    if (actor.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(PASSWORD_CHANGE_KEY, targets)) {
      throw new DomainError(MUST_CHANGE_PASSWORD, 403);
    }
    if (this.reflector.getAllAndOverride<boolean>(OWNER_KEY, targets) && actor.role !== 'owner') throw new DomainError(FORBIDDEN, 403);
    const need = this.reflector.getAllAndOverride<Requirement>(CAN_KEY, targets);
    if (need && !need.anyOf.some((n) => allows(actor.permissions, n.section, n.level))) throw new DomainError(FORBIDDEN, 403);
    return true;
  }
}
