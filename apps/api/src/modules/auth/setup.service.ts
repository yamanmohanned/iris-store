import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { DomainError, type ownerSetupSchema, passwordProblem, toE164, USERNAME_PATTERN } from '@iris/shared';
import type { z } from 'zod';
import { randomHex, safeEqual, setupCode, sha256 } from '../../common/crypto.js';
import { ENV, type Env } from '../../config/config.module.js';
import { DB, type Db } from '../../database/database.module.js';
import { PasswordService } from './passwords.js';

export const normalizeSetupCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * إنشاء حساب المالك أول مرة: لا توجد كلمة مرور افتراضية. يُطبع رمز لمرة واحدة في سجل الخادم،
 * ويُدخل مع اسم المالك وكلمة مروره في لوحة الإدارة.
 */
@Injectable()
export class SetupService implements OnApplicationBootstrap {
  private readonly log = new Logger('Setup');

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    @Inject(PasswordService) private readonly passwords: PasswordService,
  ) {}

  async required(): Promise<boolean> {
    return (await this.db.user.count({ where: { role: 'owner' } })) === 0;
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!(await this.required())) return;
    if (await this.seedFromEnv()) return;
    await this.issueCode();
  }

  /**
   * أول مدير من متغيرات البيئة (ADMIN_EMAIL وADMIN_INITIAL_PASSWORD وADMIN_PHONE اختياري)، لا من الشيفرة.
   * الحساب يُنشأ بقيد «غيّر كلمة المرور»: لا يستطيع فعل شيء قبل تعيين كلمة مرور جديدة.
   * إن لم تُضبط المتغيرات أو كانت كلمة المرور ضعيفة يعود التشغيل إلى رمز الإعداد المطبوع في السجل.
   */
  private async seedFromEnv(): Promise<boolean> {
    const { ADMIN_EMAIL: email, ADMIN_INITIAL_PASSWORD: password, ADMIN_PHONE, ADMIN_NAME } = this.env;
    if (!email || !password) return false;
    const base = (email.split('@')[0] ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 28);
    const username = USERNAME_PATTERN.test(base) ? base : `admin-${randomHex(3)}`;
    const problem = passwordProblem(password, username);
    if (problem || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      this.log.error(
        `ADMIN_EMAIL / ADMIN_INITIAL_PASSWORD ignored: ${problem ?? 'ADMIN_EMAIL is not a valid email address'}. Falling back to the setup code.`,
      );
      return false;
    }
    const phone = ADMIN_PHONE ? toE164(ADMIN_PHONE) : null;
    if (ADMIN_PHONE && !phone) this.log.warn('ADMIN_PHONE is not a valid Iraqi phone number and was ignored.');
    const passwordHash = await this.passwords.hash(password);
    const created = await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('owner-setup', 0))`;
      if ((await tx.user.count({ where: { role: 'owner' } })) > 0) return false;
      await tx.user.create({
        data: {
          id: `u-${randomHex(6)}`,
          username,
          email: email.toLowerCase(),
          phone,
          name: ADMIN_NAME ?? 'مالك المتجر',
          title: 'المالك',
          role: 'owner',
          ordersAccess: 'edit',
          productsAccess: 'edit',
          categoriesAccess: 'edit',
          settingsAccess: 'edit',
          passwordHash,
          mustChangePassword: true,
        },
      });
      await tx.ownerSetupCode.deleteMany({});
      return true;
    });
    if (created)
      this.log.warn(`Owner account created from ADMIN_EMAIL (sign in with ${email}; a new password is required at first sign-in).`);
    return created;
  }

  /** يولّد رمزاً جديداً (أو يعتمد OWNER_SETUP_CODE) ويطبعه في السجل. */
  async issueCode(): Promise<string> {
    const code = this.env.OWNER_SETUP_CODE ?? setupCode();
    const codeHash = sha256(normalizeSetupCode(code));
    await this.db.ownerSetupCode.upsert({ where: { id: 1 }, create: { id: 1, codeHash }, update: { codeHash, createdAt: new Date() } });
    const origin = this.env.SITE_URL ?? '<store address>';
    this.log.warn(
      this.env.OWNER_SETUP_CODE
        ? `No owner account yet. Open ${origin}/admin/login and use the OWNER_SETUP_CODE value to create it.`
        : `No owner account yet. Open ${origin}/admin/login and enter setup code: ${code}`,
    );
    return code;
  }

  async createOwner(input: z.output<typeof ownerSetupSchema>) {
    const passwordHash = await this.passwords.hash(input.password);
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('owner-setup', 0))`;
      if ((await tx.user.count({ where: { role: 'owner' } })) > 0) throw new DomainError('حساب المالك موجود. سجّل الدخول.', 409);
      const stored = await tx.ownerSetupCode.findUnique({ where: { id: 1 } });
      if (!stored || !safeEqual(stored.codeHash, sha256(input.code)))
        throw new DomainError('رمز الإعداد غير صحيح. انسخه من سجل الخادم.', 403);
      if (await tx.user.findUnique({ where: { username: input.username } })) throw new DomainError('اسم الدخول مستخدم لموظف آخر.', 409);
      const user = await tx.user.create({
        data: {
          id: `u-${randomHex(6)}`,
          username: input.username,
          name: input.name,
          title: 'المالك',
          role: 'owner',
          ordersAccess: 'edit',
          productsAccess: 'edit',
          categoriesAccess: 'edit',
          settingsAccess: 'edit',
          passwordHash,
          lastLoginAt: new Date(),
        },
      });
      await tx.ownerSetupCode.deleteMany({});
      return user;
    });
  }
}
