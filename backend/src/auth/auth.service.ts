import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { fail } from '../common/fail.js';
import { asciiLower, str } from '../common/validators.js';
import { sleep } from '../common/http.js';
import { RateLimiter } from '../rate-limit/rate-limiter.service.js';
import { DOCUMENT_STORE, type DocumentStore } from '../storage/document-store.js';
import { UsersRepository } from '../users/users.repository.js';
import type { Actor, AdminProfile, StaffRecord } from './auth.types.js';
import { cleanPermissions, FULL_ACCESS } from './permissions.js';
import { passwordProblem } from './password-policy.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';

const NOT_CONFIGURED =
  'لم تُضبط كلمة مرور المالك بعد. اضبط متغير البيئة IRIS_ADMIN_PASSWORD بكلمة مرور قوية: 8 أحرف على الأقل، ليست شائعة، ولا تحتوي اسم الدخول.';
const LOGIN_WINDOW = 15 * 60;

interface OwnerAuthDoc {
  hash?: string;
  changedAt?: string;
  ver?: number;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DOCUMENT_STORE) private readonly store: DocumentStore,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly users: UsersRepository,
    private readonly limiter: RateLimiter,
  ) {}

  /* ───────── owner ───────── */

  ownerProfile(): AdminProfile {
    return {
      id: 'owner',
      username: asciiLower(this.config.admin.username),
      name: this.config.admin.name,
      title: 'المالك',
      role: 'owner',
      permissions: { ...FULL_ACCESS },
    };
  }

  private async ownerDoc(): Promise<OwnerAuthDoc | undefined> {
    return this.store.read<OwnerAuthDoc>('auth');
  }

  private async ownerVer(): Promise<number> {
    return Number((await this.ownerDoc())?.ver ?? 0);
  }

  /** Stored hash (changed from the panel) → env bcrypt hash → env plain text. */
  private async passwordRecord(): Promise<{ hash: string } | { plain: string }> {
    const doc = await this.ownerDoc();
    if (doc?.hash) return { hash: doc.hash };
    const pw = this.config.admin.password;
    return PasswordService.isHash(pw) ? { hash: pw } : { plain: pw };
  }

  /** Is the owner able to sign in at all? A weak or placeholder env password counts as not configured. */
  async passwordConfigured(): Promise<boolean> {
    const rec = await this.passwordRecord();
    if ('hash' in rec) return true;
    return rec.plain !== '' && rec.plain !== 'CHANGE-ME' && passwordProblem(rec.plain, this.config.admin.username) === null;
  }

  async ownerPasswordMatches(password: string): Promise<boolean> {
    const rec = await this.passwordRecord();
    return 'hash' in rec ? this.passwords.verify(password, rec.hash) : this.passwords.plainEquals(rec.plain, password);
  }

  /* ───────── current account ───────── */

  staffProfile(u: StaffRecord): AdminProfile {
    return { id: u.id, username: u.username, name: u.name, title: u.title !== '' ? u.title : 'موظف', role: 'staff', permissions: cleanPermissions(u.permissions) };
  }

  /** The account a session cookie belongs to (re-validated against the live account on every call), or null. */
  async actorFor(token: string | null): Promise<Actor | null> {
    const s = await this.sessions.get(token);
    if (!s || !token) return null;
    if (s.uid === 'owner') return s.ver === (await this.ownerVer()) ? { ...this.ownerProfile(), token } : null;
    const u = (await this.users.list()).find((x) => x.id === s.uid);
    if (!u || !u.active || Number(u.ver) !== s.ver) return null;
    return { ...this.staffProfile(u), token };
  }

  /* ───────── login / logout ───────── */

  /** Checks credentials and opens a session. Returns the profile and the new cookie token. */
  async login(ip: string, readBody: () => Promise<Record<string, unknown>>, previousToken: string | null): Promise<{ admin: AdminProfile; token: string }> {
    if (!(await this.passwordConfigured())) fail(NOT_CONFIGURED, 503);
    // Each attempt is counted *before* it is checked and cleared on success, so parallel guesses cannot all slip under the limit.
    if (!this.limiter.allow('login', ip, 8, LOGIN_WINDOW)) fail('محاولات كثيرة خاطئة. حاول بعد 15 دقيقة.', 429);
    const body = await readBody();
    const username = asciiLower(str(body.username, 120, true, 'اسم المستخدم'));
    const password = typeof body.password === 'string' ? body.password.slice(0, 1024) : '';
    const account = `u:${username}`;
    if (!this.limiter.allow('login-user', account, 20, LOGIN_WINDOW)) fail('محاولات خاطئة كثيرة على هذا الحساب. حاول بعد 15 دقيقة.', 429);

    const owner = this.ownerProfile();
    let profile: AdminProfile | null = null;
    let ver = 0;
    if (username === owner.username) {
      if (await this.ownerPasswordMatches(password)) {
        profile = owner;
        ver = await this.ownerVer();
      }
    } else {
      const staff = (await this.users.list()).find((u) => u.username === username);
      if (!staff) await this.passwords.burn(password);
      else if (await this.passwords.verify(password, staff.hash)) {
        if (!staff.active) fail('هذا الحساب موقوف. تواصل مع مالك المتجر.', 403);
        await this.store.transaction(async () => {
          const list = await this.users.list();
          const me = list.find((u) => u.id === staff.id);
          if (me) {
            me.lastLoginAt = new Date().toISOString();
            await this.users.save(list);
          }
        });
        profile = this.staffProfile(staff);
        ver = Number(staff.ver);
      }
    }
    if (!profile) {
      await sleep(400);
      fail('اسم المستخدم أو كلمة المرور غير صحيحة.', 401);
    }
    this.limiter.reset('login', ip);
    this.limiter.reset('login-user', account);
    await this.sessions.destroy(previousToken); // fresh session id on every login (no fixation)
    const token = await this.sessions.create(profile.id, ver);
    return { admin: profile, token };
  }

  async logout(token: string | null): Promise<void> {
    await this.sessions.destroy(token);
  }

  /* ───────── own password ───────── */

  async changeOwnPassword(actor: Actor, body: Record<string, unknown>): Promise<void> {
    const current = typeof body.current === 'string' ? body.current : '';
    const next = typeof body.next === 'string' ? body.next : '';
    const problem = passwordProblem(next, actor.username);
    if (problem !== null) fail(problem);
    if (next === current) fail('اختر كلمة مرور جديدة مختلفة عن الحالية.');

    if (actor.role === 'owner') {
      if (!(await this.ownerPasswordMatches(current))) fail('كلمة المرور الحالية غير صحيحة.', 400);
      const hash = await this.passwords.hash(next);
      // Other sessions of the owner end (the old password may have leaked); this one stays.
      const ver = await this.store.transaction(async () => {
        const v = (await this.ownerVer()) + 1;
        await this.store.write('auth', { hash, changedAt: new Date().toISOString(), ver: v });
        return v;
      });
      await this.sessions.setVer(actor.token, ver);
      return;
    }

    const record = (await this.users.list()).find((u) => u.id === actor.id);
    if (!record) fail('الحساب غير موجود.', 404);
    if (!(await this.passwords.verify(current, record.hash))) fail('كلمة المرور الحالية غير صحيحة.', 400);
    const hash = await this.passwords.hash(next);
    const ver = await this.store.transaction(async () => {
      const list = await this.users.list();
      const me = list.find((u) => u.id === actor.id);
      if (!me) fail('الحساب غير موجود.', 404);
      me.hash = hash;
      me.ver = Number(me.ver) + 1;
      me.updatedAt = new Date().toISOString();
      await this.users.save(list);
      return me.ver;
    });
    await this.sessions.setVer(actor.token, ver);
  }
}
