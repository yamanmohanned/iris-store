import { Inject, Injectable } from '@nestjs/common';
import type { AdminProfile } from '@iris/shared';
import type { Request, Response } from 'express';
import { randomToken, sha256 } from '../../common/crypto.js';
import { ENV, type Env } from '../../config/config.module.js';
import { DB, type Db } from '../../database/database.module.js';
import { profileOf } from './profile.js';

export const SESSION_COOKIE = 'iris_session';
/** عمر الجلسة المطلق (14 يوماً). */
export const SESSION_SECONDS = 14 * 24 * 60 * 60;

export interface Actor extends AdminProfile {
  sessionHash: string;
}

@Injectable()
export class SessionService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private secure(req: Request): boolean {
    return req.secure || (this.env.SITE_URL?.startsWith('https://') ?? false);
  }

  private cookieOptions(req: Request) {
    return { httpOnly: true, sameSite: 'strict' as const, secure: this.secure(req), path: '/' };
  }

  /** يفتح جلسة جديدة (رمز جديد دائماً) ويضع الكوكي. */
  async open(req: Request, res: Response, userId: string, userVersion: number): Promise<void> {
    const token = randomToken(32);
    const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000);
    await this.db.session.create({ data: { tokenHash: sha256(token), userId, userVersion, expiresAt } });
    await this.db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    res.cookie(SESSION_COOKIE, token, { ...this.cookieOptions(req), maxAge: SESSION_SECONDS * 1000 });
  }

  token(req: Request): string | null {
    const value = (req.cookies as Record<string, unknown> | undefined)?.[SESSION_COOKIE];
    return typeof value === 'string' && value.length >= 20 && value.length <= 128 ? value : null;
  }

  /** صاحب الجلسة، أو null إن انتهت أو أُوقف الحساب أو تغيّرت كلمة مروره. */
  async actor(req: Request): Promise<Actor | null> {
    const token = this.token(req);
    if (!token) return null;
    const session = await this.db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    if (!session || session.expiresAt.getTime() <= Date.now()) return null;
    const { user } = session;
    if (!user.active || user.sessionVersion !== session.userVersion) return null;
    return { ...profileOf(user), sessionHash: session.tokenHash };
  }

  async close(req: Request, res: Response): Promise<void> {
    const token = this.token(req);
    if (token) await this.db.session.deleteMany({ where: { tokenHash: sha256(token) } });
    res.clearCookie(SESSION_COOKIE, this.cookieOptions(req));
  }
}
