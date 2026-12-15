import { applyDecorators, createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import { ApiCookieAuth, ApiForbiddenResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Section } from '@iris/shared';
import type { Request } from 'express';
import type { Actor } from './sessions.js';

export const PUBLIC_KEY = 'iris:public';
export const OWNER_KEY = 'iris:owner';
export const CAN_KEY = 'iris:can';
export const TEMP_PASSWORD_KEY = 'iris:temp-password';

export interface Requirement {
  /** يكفي تحقق أي واحدة منها */
  anyOf: Array<{ section: Section; level: 'view' | 'edit' }>;
}

/** كل المسارات تتطلب جلسة إدارة ما لم تُعلَّم Public. */
export const Public = () => SetMetadata(PUBLIC_KEY, true);

const secured = [
  ApiCookieAuth(),
  ApiUnauthorizedResponse({ description: 'لا توجد جلسة' }),
  ApiForbiddenResponse({ description: 'بلا صلاحية' }),
];

/** المسار مسموح لحساب بكلمة مرور مؤقتة (تغيير كلمة المرور نفسه). كل ما عداه يُحجب حتى تُغيَّر. */
export const AllowTemporaryPassword = () => SetMetadata(TEMP_PASSWORD_KEY, true);

export const OwnerOnly = () => applyDecorators(SetMetadata(OWNER_KEY, true), ...secured);

export const Can = (section: Section, level: 'view' | 'edit' = 'view') =>
  applyDecorators(SetMetadata(CAN_KEY, { anyOf: [{ section, level }] } satisfies Requirement), ...secured);

export const CanAny = (anyOf: Requirement['anyOf']) => applyDecorators(SetMetadata(CAN_KEY, { anyOf } satisfies Requirement), ...secured);

export const CurrentAdmin = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => {
  return ctx.switchToHttp().getRequest<Request & { admin: Actor }>().admin;
});
