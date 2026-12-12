import { Inject, Injectable } from '@nestjs/common';
import { type changePasswordSchema, DomainError, type loginSchema, passwordProblem } from '@iris/shared';
import type { z } from 'zod';
import { RateLimitService } from '../../common/rate-limit.service.js';
import { DB, type Db } from '../../database/database.module.js';
import { PasswordService } from './passwords.js';
import type { Actor } from './sessions.js';

const WINDOW = 15 * 60;
/** محاولات من العنوان الواحد. */
const IP_ATTEMPTS = 8;
/** محاولات خاطئة على حساب واحد من أي جهاز. */
const ACCOUNT_ATTEMPTS = 20;
const FAIL_DELAY_MS = 400;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(RateLimitService) private readonly rate: RateLimitService,
  ) {}

  /** كل محاولة تُحسب قبل فحص كلمة المرور وتُمسح عند النجاح: طلبات متوازية لا تتجاوز الحد. */
  async login(input: z.output<typeof loginSchema>, ip: string) {
    if (await this.rate.consume('login', ip, IP_ATTEMPTS, WINDOW))
      throw new DomainError('محاولات كثيرة خاطئة. حاول بعد 15 دقيقة.', 429, WINDOW);
    const account = input.username;
    if (await this.rate.consume('login-user', account, ACCOUNT_ATTEMPTS, WINDOW)) {
      throw new DomainError('محاولات خاطئة كثيرة على هذا الحساب. حاول بعد 15 دقيقة.', 429, WINDOW);
    }
    const user = await this.db.user.findUnique({ where: { username: account } });
    let ok = false;
    if (user) ok = await this.passwords.verify(user.passwordHash, input.password);
    else await this.passwords.verifyDummy(input.password);
    if (!user || !ok) {
      await sleep(FAIL_DELAY_MS);
      throw new DomainError('اسم المستخدم أو كلمة المرور غير صحيحة.', 401);
    }
    if (!user.active) throw new DomainError('هذا الحساب موقوف. تواصل مع مالك المتجر.', 403);
    await this.rate.reset('login', ip);
    await this.rate.reset('login-user', account);
    const rehash = this.passwords.needsRehash(user.passwordHash) ? await this.passwords.hash(input.password) : undefined;
    return this.db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), ...(rehash ? { passwordHash: rehash } : {}) } });
  }

  /** تغيير كلمة مرور الحساب الحالي: تنتهي جلساته الأخرى، وتبقى الحالية. */
  async changePassword(actor: Actor, input: z.output<typeof changePasswordSchema>): Promise<void> {
    const problem = passwordProblem(input.next, actor.username);
    if (problem) throw new DomainError(problem);
    if (input.next === input.current) throw new DomainError('اختر كلمة مرور جديدة مختلفة عن الحالية.');
    const user = await this.db.user.findUniqueOrThrow({ where: { id: actor.id } });
    if (!(await this.passwords.verify(user.passwordHash, input.current))) throw new DomainError('كلمة المرور الحالية غير صحيحة.');
    const passwordHash = await this.passwords.hash(input.next);
    await this.db.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, sessionVersion: { increment: 1 }, updatedAt: new Date() },
      });
      await tx.session.deleteMany({ where: { userId: user.id, tokenHash: { not: actor.sessionHash } } });
      await tx.session.update({ where: { tokenHash: actor.sessionHash }, data: { userVersion: updated.sessionVersion } });
    });
  }
}
