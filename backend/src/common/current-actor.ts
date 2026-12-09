import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Actor } from '../auth/auth.types.js';
import type { Req } from './http.js';

/** The signed-in account resolved by AccessGuard. */
export const CurrentActor = createParamDecorator((_data: unknown, ctx: ExecutionContext): Actor => ctx.switchToHttp().getRequest<Req>().actor!);
