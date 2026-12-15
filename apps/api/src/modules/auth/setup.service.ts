import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { DomainError, passwordProblem, toE164Iraqi, USERNAME_PATTERN, type ownerSetupSchema } from '@iris/shared';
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
    if (!(await this.seedFromEnv())) await this.issueCode();
  }

  /**
   * حساب المالك الأول من متغيرات البيئة (ADMIN_USERNAME وADMIN_INITIAL_PASSWORD، ويُستحسن ADMIN_PHONE وADMIN_NAME)
   * بدل رمز الإعداد. كلمة المرور مؤقتة: لا يعمل شيء في اللوحة حتى تُغيَّر عند أول دخول، ولا يُعاد الزرع بعد وجود مالك.
   * إن كانت القيم غير صالحة يُسجَّل السبب ويُعتمد رمز الإعداد.
   */
  private async seedFromEnv(): Promise<boolean> {
    const { ADMIN_USERNAME: username, ADMIN_INITIAL_PASSWORD: password, ADMIN_PHONE: rawPhone, ADMIN_NAME: name } = this.env;
    if (!username && !password) return false;
    const login = (username ?? '').toLowerCase();
    const phone = rawPhone ? toE164Iraqi(rawPhone) : null;
    const problem = !USERNAME_PATTERN.test(login)
      ? 'ADMIN_USERNAME must be 3-32 lowercase letters, digits or . _ -'
      : !password
        ? 'ADMIN_INITIAL_PASSWORD is missing'
        : (passwordProblem(password, login) ?? (rawPhone && !phone ? 'ADMIN_PHONE is not a valid Iraqi number' : null));
    if (problem || !password) {
      this.log.error(`ADMIN_* variables ignored: ${problem}. Falling back to the one-time setup code.`);
      return false;
    }
    try {
      await this.createOwner(
        { username: login, name: name ?? 'المالك', password, ...(phone ? { phone } : {}) },
        { mustChangePassword: true },
      );
    } catch (err) {
      if (err instanceof DomainError && err.status === 409) return true;
      throw err;
    }
    this.log.warn(
      `Owner account "${login}" created from ADMIN_* variables. Sign in and change the temporary password; then remove ADMIN_INITIAL_PASSWORD from the environment.`,
    );
    return true;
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

  /** `code` مطلوب في مسار رمز الإعداد فقط؛ الزرع من البيئة يمرّ بلا رمز. */
  async createOwner(
    input: Omit<z.output<typeof ownerSetupSchema>, 'code' | 'phone'> & { code?: string; phone?: string },
    options: { mustChangePassword?: boolean } = {},
  ) {
    const passwordHash = await this.passwords.hash(input.password);
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('owner-setup', 0))`;
      if ((await tx.user.count({ where: { role: 'owner' } })) > 0) throw new DomainError('حساب المالك موجود. سجّل الدخول.', 409);
      if (input.code !== undefined) {
        const stored = await tx.ownerSetupCode.findUnique({ where: { id: 1 } });
        if (!stored || !safeEqual(stored.codeHash, sha256(input.code)))
          throw new DomainError('رمز الإعداد غير صحيح. انسخه من سجل الخادم.', 403);
      }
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
          phone: input.phone ?? null,
          mustChangePassword: options.mustChangePassword ?? false,
          lastLoginAt: options.mustChangePassword ? null : new Date(),
        },
      });
      await tx.ownerSetupCode.deleteMany({});
      return user;
    });
  }
}
