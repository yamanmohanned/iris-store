import { Controller, Get, Inject, Post, Req, Res } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { Access } from '../common/access.js';
import { ok } from '../common/fail.js';
import { clientIp, cookieValue, isHttps, PUBLIC_BODY_MAX, readJsonBody, type Req as R, type Res as W, BODY_MAX } from '../common/http.js';
import { AuthService } from './auth.service.js';
import { SESSION_COOKIE, SESSION_MAX_AGE } from './session.service.js';

@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('login')
  @Access('public')
  async login(@Req() req: R, @Res({ passthrough: true }) res: W) {
    const { admin, token } = await this.auth.login(clientIp(req, this.config), () => readJsonBody(req, PUBLIC_BODY_MAX), cookieValue(req, SESSION_COOKIE));
    res.append('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_MAX_AGE}; HttpOnly; SameSite=Strict${isHttps(req) ? '; Secure' : ''}`);
    return ok({ admin });
  }

  @Post('logout')
  @Access('public')
  async logout(@Req() req: R, @Res({ passthrough: true }) res: W) {
    const token = cookieValue(req, SESSION_COOKIE);
    if (token) {
      await this.auth.logout(token);
      res.append('Set-Cookie', `${SESSION_COOKIE}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict${isHttps(req) ? '; Secure' : ''}`);
    }
    return ok();
  }

  @Get('me')
  @Access('public')
  async me(@Req() req: R) {
    const actor = await this.auth.actorFor(cookieValue(req, SESSION_COOKIE));
    if (!actor) return ok({ admin: null });
    const { token: _token, ...admin } = actor;
    return ok({ admin });
  }

  @Post('password')
  @Access('user')
  async changePassword(@Req() req: R) {
    await this.auth.changeOwnPassword(req.actor!, await readJsonBody(req, BODY_MAX));
    return ok();
  }
}
