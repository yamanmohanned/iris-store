import { Inject, Injectable } from '@nestjs/common';
import {
  type changePasswordSchema,
  type changePhoneSchema,
  DomainError,
  type loginSchema,
  passwordProblem,
  type resetPasswordSchema,
  toE164,
} from '@iris/shared';
import type { z } from 'zod';
import { hmacHex, safeEqual, sixDigitCode } from '../../common/crypto.js';
import { RateLimitService } from '../../common/rate-limit.service.js';
import { ENV, type Env } from '../../config/config.module.js';
import { DB, type Db } from '../../database/database.module.js';
import { SmsService } from '../sms/sms.service.js';
import { PasswordService } from './passwords.js';
import type { Actor } from './sessions.js';

const WINDOW = 15 * 60;
/** محاولات دخول من العنوان الواحد (5 كل 15 دقيقة). */
const IP_ATTEMPTS = 5;
/** محاولات خاطئة على حساب واحد من أي جهاز. */
const ACCOUNT_ATTEMPTS = 20;
const FAIL_DELAY_MS = 400;

export const BAD_CREDENTIALS = 'البريد الإلكتروني أو رقم الهاتف أو كلمة المرور غير صحيحة.';
export const RESET_ACCEPTED = 'إن كان هذا الرقم مسجلاً فقد أُرسل إليه رمز. تحقق من رسائلك.';
const BAD_CODE = 'الرمز غير صحيح أو انتهت صلاحيته.';

export const RESET_CODE_MINUTES = 10;
export const RESET_MAX_WRONG = 5;
export const RESET_RESEND_SECONDS = 60;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(RateLimitService) private readonly rate: RateLimitService,
    @Inject(SmsService) private readonly sms: SmsService,
  ) {}

  /** من يطابق المعرّف: هاتف عراقي (أي صيغة) أو بريد أو اسم دخول. */
  private findByIdentifier(identifier: string) {
    const phone = /^[+\d][\d\s()-]{8,}$/.test(identifier) ? toE164(identifier) : null;
    if (phone) return this.db.user.findUnique({ where: { phone } });
    return this.db.user.findFirst({ where: { OR: [{ username: identifier }, { email: identifier }] } });
  }

  /** كل محاولة تُحسب قبل فحص كلمة المرور وتُمسح عند النجاح: طلبات متوازية لا تتجاوز الحد. */
  async login(input: z.output<typeof loginSchema>, ip: string) {
    if (await this.rate.consume('login', ip, IP_ATTEMPTS, WINDOW))
      throw new DomainError('محاولات كثيرة خاطئة. حاول بعد 15 دقيقة.', 429, WINDOW);
    const account = input.username;
    if (await this.rate.consume('login-user', account, ACCOUNT_ATTEMPTS, WINDOW)) {
      throw new DomainError('محاولات خاطئة كثيرة على هذا الحساب. حاول بعد 15 دقيقة.', 429, WINDOW);
    }
    const user = await this.findByIdentifier(account);
    let ok = false;
    if (user) ok = await this.passwords.verify(user.passwordHash, input.password);
    else await this.passwords.verifyDummy(input.password);
    if (!user || !ok) {
      await sleep(FAIL_DELAY_MS);
      throw new DomainError(BAD_CREDENTIALS, 401);
    }
    if (!user.active) throw new DomainError('هذا الحساب موقوف. تواصل مع مالك المتجر.', 403);
    await this.rate.reset('login', ip);
    await this.rate.reset('login-user', account);
    const rehash = this.passwords.needsRehash(user.passwordHash) ? await this.passwords.hash(input.password) : undefined;
    return this.db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), ...(rehash ? { passwordHash: rehash } : {}) } });
  }

  /** تغيير كلمة مرور الحساب الحالي: تنتهي جلساته الأخرى، وتبقى الحالية، ويُرفع قيد التغيير الإجباري. */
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
        data: { passwordHash, mustChangePassword: false, sessionVersion: { increment: 1 }, updatedAt: new Date() },
      });
      await tx.session.deleteMany({ where: { userId: user.id, tokenHash: { not: actor.sessionHash } } });
      await tx.session.update({ where: { tokenHash: actor.sessionHash }, data: { userVersion: updated.sessionVersion } });
    });
  }

  /** تغيير هاتف الدخول (يتطلب كلمة المرور الحالية). */
  async changePhone(actor: Actor, input: z.output<typeof changePhoneSchema>): Promise<void> {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: actor.id } });
    if (!(await this.passwords.verify(user.passwordHash, input.current))) throw new DomainError('كلمة المرور الحالية غير صحيحة.');
    const taken = await this.db.user.findUnique({ where: { phone: input.phone } });
    if (taken && taken.id !== user.id) throw new DomainError('هذا الرقم مستخدم لحساب آخر.', 409);
    await this.db.$transaction([
      this.db.user.update({ where: { id: user.id }, data: { phone: input.phone, updatedAt: new Date() } }),
      // رمز استرجاع صادر للرقم القديم لا يبقى صالحاً
      this.db.passwordReset.deleteMany({ where: { userId: user.id } }),
    ]);
  }

  /**
   * طلب رمز الاسترجاع. الرد واحد دائماً (وجود الرقم لا يظهر منه). الحدود تُحسب لكل رقم ولكل عنوان
   * سواء وُجد الرقم أم لا، فتجاوزها (429) لا يكشف شيئاً أيضاً.
   */
  async requestReset(phone: string, ip: string): Promise<{ message: string; resendAfter: number }> {
    if ((await this.rate.consume('reset-ip', ip, 10, 3600)) || (await this.rate.consume('reset-phone', phone, 3, 3600))) {
      throw new DomainError('طلبات كثيرة. حاول بعد ساعة.', 429, 3600);
    }
    const reply = { message: RESET_ACCEPTED, resendAfter: RESET_RESEND_SECONDS };
    const user = await this.db.user.findUnique({ where: { phone }, include: { passwordResets: true } });
    if (!user || !user.active) {
      await this.passwords.verifyDummy('timing-only');
      return reply;
    }
    const last = user.passwordResets[0];
    if (last && Date.now() - last.sentAt.getTime() < RESET_RESEND_SECONDS * 1000) return reply;
    const code = sixDigitCode();
    const data = {
      codeHash: hmacHex(code, this.env.APP_SECRET, `reset:${user.id}`),
      attempts: 0,
      sentAt: new Date(),
      expiresAt: new Date(Date.now() + RESET_CODE_MINUTES * 60_000),
    };
    await this.db.passwordReset.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
    // لا ننتظر المزوّد: زمن الرد لا يميّز الرقم المسجل من غيره
    void this.sms.send(phone, `رمز استرجاع كلمة المرور في آيريس: ${code}\nصالح ${RESET_CODE_MINUTES} دقائق. لا تشاركه مع أحد.`);
    return reply;
  }

  /** يتحقق من الرمز ويعيّن كلمة المرور الجديدة، ثم يُنهي كل جلسات الحساب ويبطل الرمز. */
  async resetPassword(input: z.output<typeof resetPasswordSchema>, ip: string): Promise<void> {
    if (await this.rate.consume('reset-verify-ip', ip, 20, WINDOW)) throw new DomainError('محاولات كثيرة. حاول بعد 15 دقيقة.', 429, WINDOW);
    const user = await this.db.user.findUnique({ where: { phone: input.phone } });
    if (!user || !user.active) {
      await sleep(FAIL_DELAY_MS);
      throw new DomainError(BAD_CODE);
    }
    const problem = passwordProblem(input.password, user.username);
    if (problem) throw new DomainError(problem);
    // المحاولة تُحجز قبل المقارنة: طلبات متوازية لا تتجاوز حد الخمس
    const reserved = await this.db.passwordReset.updateMany({
      where: { userId: user.id, attempts: { lt: RESET_MAX_WRONG }, expiresAt: { gt: new Date() } },
      data: { attempts: { increment: 1 } },
    });
    const record = reserved.count ? await this.db.passwordReset.findUnique({ where: { userId: user.id } }) : null;
    if (!record) {
      await this.db.passwordReset.deleteMany({
        where: { userId: user.id, OR: [{ attempts: { gte: RESET_MAX_WRONG } }, { expiresAt: { lte: new Date() } }] },
      });
      throw new DomainError(BAD_CODE);
    }
    if (!safeEqual(record.codeHash, hmacHex(input.code, this.env.APP_SECRET, `reset:${user.id}`))) {
      if (record.attempts >= RESET_MAX_WRONG) await this.db.passwordReset.deleteMany({ where: { userId: user.id } });
      throw new DomainError(BAD_CODE);
    }
    const passwordHash = await this.passwords.hash(input.password);
    await this.db.$transaction(async (tx) => {
      // الرمز يُستهلك مرة واحدة: حذفه شرط لنجاح الطلب (يمنع استعماله في طلبين متوازيين)
      const used = await tx.passwordReset.deleteMany({ where: { userId: user.id, codeHash: record.codeHash } });
      if (!used.count) throw new DomainError(BAD_CODE);
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false, sessionVersion: { increment: 1 }, updatedAt: new Date() },
      });
      await tx.session.deleteMany({ where: { userId: user.id } });
    });
    await this.rate.reset('login-user', user.username);
    void this.sms.send(input.phone, 'تم تغيير كلمة مرور حسابك في آيريس. إن لم تكن أنت فتواصل مع مالك المتجر فوراً.');
  }
}
