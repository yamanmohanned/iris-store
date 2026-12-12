import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { DomainError, type ownerSetupSchema } from '@iris/shared';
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
    if (await this.required()) await this.issueCode();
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
