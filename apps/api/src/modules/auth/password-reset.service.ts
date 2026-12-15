import { Inject, Injectable } from '@nestjs/common';
import { DomainError, passwordProblem } from '@iris/shared';
import { hmac, safeEqual, sixDigitCode } from '../../common/crypto.js';
import { RateLimitService } from '../../common/rate-limit.service.js';
import { ENV, type Env } from '../../config/config.module.js';
import { DB, type Db } from '../../database/database.module.js';
import { SmsService } from '../sms/sms.service.js';
import { PasswordService } from './passwords.js';

export const RESET_GENERIC = 'إن كان هذا الرقم مسجَّلاً فقد أُرسل إليه رمز تحقق.';
const INVALID = 'الرمز غير صحيح أو منتهي الصلاحية. اطلب رمزاً جديداً.';
/** صلاحية الرمز. */
export const CODE_TTL_SECONDS = 10 * 60;
/** أقصى محاولات خاطئة لكل رمز. */
export const MAX_CODE_ATTEMPTS = 5;
/** الانتظار بين رمزين لنفس الرقم. */
export const RESEND_SECONDS = 60;

/**
 * استعادة كلمة مرور الإدارة برسالة قصيرة. الرد على الطلب واحد دائماً (موجود الرقم أم لا)، ولا تُحفظ إلا بصمة الرمز
 * (HMAC بمفتاح التطبيق)، ويُحجز الإرسال بعد الرد حتى لا يكشف زمن الاستجابة وجود الحساب.
 */
@Injectable()
export class PasswordResetService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    @Inject(RateLimitService) private readonly rate: RateLimitService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(SmsService) private readonly sms: SmsService,
  ) {}

  private digest(userId: string, code: string): string {
    return hmac(this.env.APP_SECRET, `password-reset:${userId}:${code}`);
  }

  async request(phone: string, ip: string): Promise<void> {
    if (await this.rate.consume('reset-ip', ip, 10, 3600)) throw new DomainError('محاولات كثيرة. حاول بعد ساعة.', 429, 3600);
    // الانتظار والحد الساعي يسريان على كل رقم سواء سُجِّل أم لا: لا فرق في الرد
    if (await this.rate.consume('reset-wait', phone, 1, RESEND_SECONDS)) return;
    if (await this.rate.consume('reset-hour', phone, 5, 3600)) return;
    const user = await this.db.user.findUnique({ where: { phone } });
    if (!user || !user.active) return;
    const code = sixDigitCode();
    const expiresAt = new Date(Date.now() + CODE_TTL_SECONDS * 1000);
    const codeHash = this.digest(user.id, code);
    await this.db.passwordResetCode.upsert({
      where: { userId: user.id },
      create: { userId: user.id, codeHash, expiresAt },
      update: { codeHash, expiresAt, attempts: 0, createdAt: new Date() },
    });
    void this.sms.send(phone, `رمز استعادة كلمة المرور في آيريس ستور: ${code}\nصالح 10 دقائق. لا تشاركه مع أحد.`);
  }

  async confirm(input: { phone: string; code: string; password: string }, ip: string): Promise<void> {
    if (await this.rate.consume('reset-confirm-ip', ip, 10, 900)) throw new DomainError('محاولات كثيرة. حاول بعد 15 دقيقة.', 429, 900);
    if (await this.rate.consume('reset-confirm-phone', input.phone, 10, 900))
      throw new DomainError('محاولات كثيرة. حاول بعد 15 دقيقة.', 429, 900);
    const user = await this.db.user.findUnique({ where: { phone: input.phone }, include: { resetCode: true } });
    const stored = user?.resetCode;
    if (!user || !user.active || !stored || stored.expiresAt.getTime() <= Date.now()) {
      if (stored) await this.db.passwordResetCode.deleteMany({ where: { id: stored.id } });
      throw new DomainError(INVALID);
    }
    // المحاولة تُحسب قبل المقارنة (ذرّياً): طلبات متوازية لا تتجاوز الحد
    const { attempts } = await this.db.passwordResetCode.update({ where: { id: stored.id }, data: { attempts: { increment: 1 } } });
    if (attempts > MAX_CODE_ATTEMPTS || !safeEqual(stored.codeHash, this.digest(user.id, input.code))) {
      if (attempts >= MAX_CODE_ATTEMPTS) await this.db.passwordResetCode.deleteMany({ where: { id: stored.id } });
      throw new DomainError(INVALID);
    }
    const problem = passwordProblem(input.password, user.username);
    if (problem) throw new DomainError(problem);
    const passwordHash = await this.passwords.hash(input.password);
    await this.db.$transaction(async (tx) => {
      // يُستهلك الرمز مرة واحدة: النداء المتوازي الثاني لا يجد ما يحذفه فيفشل
      const { count } = await tx.passwordResetCode.deleteMany({ where: { id: stored.id } });
      if (count !== 1) throw new DomainError(INVALID);
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false, sessionVersion: { increment: 1 }, updatedAt: new Date() },
      });
      await tx.session.deleteMany({ where: { userId: user.id } });
    });
    await Promise.all([this.rate.reset('login-user', user.username), this.rate.reset('login-user', input.phone)]);
    void this.sms.send(input.phone, 'تم تغيير كلمة مرور حسابك في آيريس ستور. إن لم تكن أنت فتواصل مع مالك المتجر فوراً.');
  }
}
