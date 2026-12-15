import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  changePasswordSchema,
  changePhoneSchema,
  DomainError,
  loginSchema,
  ownerSetupSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
} from '@iris/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { clientIp } from '../../common/client.js';
import { RateLimitService } from '../../common/rate-limit.service.js';
import { ApiZod, zod } from '../../common/zod.js';
import { AllowTemporaryPassword, CurrentAdmin, Public } from './access.js';
import { AuthService } from './auth.service.js';
import { PasswordResetService, RESET_GENERIC } from './password-reset.service.js';
import { profileOf } from './profile.js';
import { SessionService, type Actor } from './sessions.js';
import { SetupService } from './setup.service.js';

const publicProfile = (actor: Actor) => {
  const { sessionHash: _sessionHash, ...profile } = actor;
  return profile;
};

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(SetupService) private readonly setup: SetupService,
    @Inject(PasswordResetService) private readonly reset: PasswordResetService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'تسجيل دخول المالك أو الموظف' })
  @ApiZod(loginSchema)
  async login(@Body(zod(loginSchema)) body: z.output<typeof loginSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!body.username) throw new DomainError('رقم الهاتف أو اسم المستخدم مطلوب.');
    const user = await this.auth.login(body, clientIp(req));
    await this.sessions.close(req, res);
    await this.sessions.open(req, res, user.id, user.sessionVersion);
    return { admin: profileOf(user) };
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.sessions.close(req, res);
    return {};
  }

  @Public()
  @Get('me')
  @ApiOperation({ summary: 'الحساب الحالي (أو null)، وهل المتجر بحاجة إلى إنشاء حساب المالك' })
  async me(@Req() req: Request) {
    const actor = await this.sessions.actor(req);
    if (actor) return { admin: publicProfile(actor), setupRequired: false };
    return { admin: null, setupRequired: await this.setup.required() };
  }

  @Post('password')
  @AllowTemporaryPassword()
  @HttpCode(200)
  @ApiZod(changePasswordSchema)
  async password(@CurrentAdmin() actor: Actor, @Body(zod(changePasswordSchema)) body: z.output<typeof changePasswordSchema>) {
    await this.auth.changePassword(actor, body);
    return {};
  }

  @Post('phone')
  @HttpCode(200)
  @ApiOperation({ summary: 'تغيير هاتف الدخول الخاص بالحساب (يتطلب كلمة المرور الحالية)' })
  @ApiZod(changePhoneSchema)
  async phone(@CurrentAdmin() actor: Actor, @Body(zod(changePhoneSchema)) body: z.output<typeof changePhoneSchema>) {
    const user = await this.auth.changePhone(actor, body);
    return { admin: profileOf(user) };
  }

  @Public()
  @Post('password-reset/request')
  @HttpCode(200)
  @ApiOperation({ summary: 'طلب رمز استعادة كلمة المرور برسالة قصيرة (الرد واحد سواء كان الرقم مسجَّلاً أم لا)' })
  @ApiZod(passwordResetRequestSchema)
  async resetRequest(@Body(zod(passwordResetRequestSchema)) body: z.output<typeof passwordResetRequestSchema>, @Req() req: Request) {
    await this.reset.request(body.phone, clientIp(req));
    return { message: RESET_GENERIC };
  }

  @Public()
  @Post('password-reset/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'إدخال الرمز وتعيين كلمة مرور جديدة؛ تنتهي كل الجلسات' })
  @ApiZod(passwordResetConfirmSchema)
  async resetConfirm(@Body(zod(passwordResetConfirmSchema)) body: z.output<typeof passwordResetConfirmSchema>, @Req() req: Request) {
    await this.reset.confirm(body, clientIp(req));
    return {};
  }
}

@ApiTags('auth')
@Controller('setup')
export class SetupController {
  constructor(
    @Inject(SetupService) private readonly setup: SetupService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(RateLimitService) private readonly rate: RateLimitService,
  ) {}

  @Public()
  @Get()
  async status() {
    return { required: await this.setup.required() };
  }

  @Public()
  @Post()
  @ApiOperation({ summary: 'إنشاء حساب المالك برمز الإعداد المطبوع في سجل الخادم' })
  @ApiZod(ownerSetupSchema)
  async create(
    @Body(zod(ownerSetupSchema)) body: z.output<typeof ownerSetupSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if ((await this.rate.consume('setup', clientIp(req), 8, 900)) || (await this.rate.consume('setup-all', 'all', 40, 900))) {
      throw new DomainError('محاولات كثيرة. حاول بعد 15 دقيقة.', 429, 900);
    }
    const user = await this.setup.createOwner(body);
    await this.sessions.open(req, res, user.id, user.sessionVersion);
    return { admin: profileOf(user) };
  }
}
