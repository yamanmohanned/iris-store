import { Body, Controller, HttpCode, Inject, Injectable, Module, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { readCatalog, replaceCatalog, starterCatalog } from '@iris/database';
import { DEFAULT_SETTINGS, DomainError, RESET_PHRASE, resetSchema, type ResetMode } from '@iris/shared';
import type { Request } from 'express';
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { clientIp } from '../../common/client.js';
import { RateLimitService } from '../../common/rate-limit.service.js';
import { ApiZod, zod } from '../../common/zod.js';
import { ENV, type Env } from '../../config/config.module.js';
import { DB, type Db } from '../../database/database.module.js';
import { CurrentAdmin, OwnerOnly } from '../auth/access.js';
import { PasswordService } from '../auth/passwords.js';
import type { Actor } from '../auth/sessions.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type ResetInput = { mode: ResetMode; confirmed: boolean; password: string };

/**
 * إعادة ضبط المتجر قبل تسليمه أو تفريغه: يحذف الطلبات والزبائن وحسابات الموظفين وربط إنستغرام والملفات المرفوعة،
 * ويعيد الكتالوج فارغاً أو بالمحتوى الافتتاحي. حساب المالك يبقى. نسخة من البيانات تُحفظ في قاعدة البيانات.
 */
@Injectable()
export class ResetService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(RateLimitService) private readonly rate: RateLimitService,
  ) {}

  async reset(actor: Actor, input: ResetInput, ip: string) {
    if (await this.rate.consume('reset', ip, 5, 15 * 60)) throw new DomainError('محاولات كثيرة. حاول بعد 15 دقيقة.', 429, 900);
    if (!input.confirmed) throw new DomainError(`اكتب العبارة «${RESET_PHRASE}» كما هي للتأكيد.`);
    const owner = await this.db.user.findUniqueOrThrow({ where: { id: actor.id } });
    if (!(await this.passwords.verify(owner.passwordHash, input.password))) {
      await sleep(400);
      // 403 لا 401: الجلسة ما زالت صالحة، الخطأ في كلمة المرور المكتوبة فقط
      throw new DomainError('كلمة المرور غير صحيحة.', 403);
    }
    await this.rate.reset('reset', ip);

    const catalog = await this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('catalog', 0))`;
        const current = await readCatalog(tx);
        const orders = await tx.order.findMany({ include: { items: true } });
        const staff = await tx.user.findMany({
          where: { role: 'staff' },
          select: { id: true, username: true, name: true, title: true, active: true, createdAt: true },
        });
        await tx.catalogSnapshot.create({
          data: { reason: 'reset', data: JSON.parse(JSON.stringify({ catalog: current, orders, staff })) },
        });
        await tx.order.deleteMany({});
        await tx.customer.deleteMany({});
        await tx.user.deleteMany({ where: { role: 'staff' } });
        await tx.instagramConnection.deleteMany({});
        await replaceCatalog(
          tx,
          input.mode === 'starter' ? starterCatalog() : { categories: [], products: [], settings: { ...DEFAULT_SETTINGS } },
        );
        // أرقام الطلبات تبدأ من جديد
        await tx.$executeRaw`ALTER SEQUENCE orders_id_seq RESTART WITH 1055`;
        return readCatalog(tx);
      },
      { maxWait: 20_000, timeout: 60_000 },
    );
    await this.clearUploads();
    return { catalog, mode: input.mode };
  }

  /** يحذف محتوى مجلد الرفع فقط (لا المجلد نفسه، فقد يكون قرصاً مركّباً). */
  private async clearUploads(): Promise<void> {
    const entries = await readdir(this.env.uploadDir).catch(() => [] as string[]);
    for (const entry of entries) {
      if (/^(\d{4}|fonts)$/.test(entry)) await rm(join(this.env.uploadDir, entry), { recursive: true, force: true });
    }
  }
}

@ApiTags('system')
@Controller('admin/system')
class SystemController {
  constructor(@Inject(ResetService) private readonly resets: ResetService) {}

  @Post('reset')
  @HttpCode(200)
  @OwnerOnly()
  @ApiOperation({ summary: 'إعادة ضبط المتجر (تتطلب عبارة التأكيد وكلمة مرور المالك)' })
  @ApiZod(resetSchema)
  reset(@CurrentAdmin() actor: Actor, @Body(zod(resetSchema)) body: ResetInput, @Req() req: Request) {
    return this.resets.reset(actor, body, clientIp(req));
  }
}

@Module({ controllers: [SystemController], providers: [ResetService] })
export class SystemModule {}
