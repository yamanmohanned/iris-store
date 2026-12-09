import { applyDecorators, CanActivate, ExecutionContext, HttpCode, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from '../auth/auth.service.js';
import type { Section } from '../auth/auth.types.js';
import { allows, canEditCatalog } from '../auth/permissions.js';
import { SESSION_COOKIE } from '../auth/session.service.js';
import { fail } from './fail.js';
import { cookieValue, requireSameOrigin, type Req } from './http.js';

/** Who may call a route. `catalogEdit` = edit on at least one of products/categories/settings. */
export type Need = 'public' | 'user' | 'owner' | 'catalogEdit' | { section: Section; level: 'view' | 'edit' };

const ACCESS_KEY = 'iris:access';

/**
 * Declares a route's audience (default is the strictest sensible reading: undeclared = public GET only is NOT assumed —
 * every JSON route in this codebase declares its own `@Access`). Also pins the success status to 200 like PHP did.
 */
export const Access = (need: Need) => applyDecorators(SetMetadata(ACCESS_KEY, need), HttpCode(200));

const DENIED = 'لا تملك صلاحية لهذا الإجراء. اطلبها من مالك المتجر.';

/**
 * Global guard = PHP `iris_require_same_origin` + `iris_require_user` + `iris_require_access/owner`:
 * 1) CSRF header/Origin for everything except public GETs, 2) signed-in account, 3) permission.
 */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const need = this.reflector.getAllAndOverride<Need | undefined>(ACCESS_KEY, [context.getHandler(), context.getClass()]) ?? 'public';
    const req = context.switchToHttp().getRequest<Req>();
    const safeMethod = req.method === 'GET' || req.method === 'HEAD';
    if (!safeMethod || need !== 'public') requireSameOrigin(req);
    if (need === 'public') return true;

    const actor = await this.auth.actorFor(cookieValue(req, SESSION_COOKIE));
    if (!actor) fail('انتهت الجلسة. يرجى تسجيل الدخول من جديد.', 401);
    const permitted =
      need === 'user' ||
      (need === 'owner' && actor.role === 'owner') ||
      (need === 'catalogEdit' && canEditCatalog(actor.permissions)) ||
      (typeof need === 'object' && allows(actor.permissions, need.section, need.level));
    if (!permitted) fail(DENIED, 403);
    req.actor = actor;
    return true;
  }
}
