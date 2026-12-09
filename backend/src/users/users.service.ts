import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { cleanPermissions, MAX_STAFF, USERNAME_PATTERN } from '../auth/permissions.js';
import { passwordProblem } from '../auth/password-policy.js';
import { PasswordService } from '../auth/password.service.js';
import { SessionService } from '../auth/session.service.js';
import type { StaffPublic, StaffRecord } from '../auth/auth.types.js';
import { fail } from '../common/fail.js';
import { asciiLower, mbLen, str } from '../common/validators.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DOCUMENT_STORE, type DocumentStore } from '../storage/document-store.js';
import { UsersRepository } from './users.repository.js';

export const toPublic = ({ hash: _h, ver: _v, ...u }: StaffRecord): StaffPublic => ({
  ...u,
  active: Boolean(u.active),
  permissions: cleanPermissions(u.permissions),
});

@Injectable()
export class UsersService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DOCUMENT_STORE) private readonly store: DocumentStore,
    private readonly repo: UsersRepository,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
  ) {}

  ownerUsername(): string {
    return asciiLower(this.config.admin.username);
  }

  async list(): Promise<StaffPublic[]> {
    return (await this.repo.list()).map(toPublic);
  }

  /** Create or update a staff account (PHP `route_users_save`). */
  async save(input: Record<string, unknown>): Promise<StaffPublic[]> {
    // Hash outside the lock (slow); the lock only guards the read-modify-write.
    const password = typeof input.password === 'string' ? input.password : '';
    const newHash = password !== '' ? await this.passwords.hash(password) : '';

    return this.store.transaction(async () => {
      const users = await this.repo.list();
      const id = typeof input.id === 'string' ? input.id : '';
      let index = -1;
      if (id !== '') {
        index = users.findIndex((u) => u.id === id);
        if (index < 0) fail('الموظف غير موجود.', 404);
      }

      const username = asciiLower((typeof input.username === 'string' ? input.username : '').replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''));
      if (!USERNAME_PATTERN.test(username)) fail('اسم الدخول من 3 إلى 32 حرفاً إنجليزياً صغيراً أو رقماً أو (. _ -).');
      if (username === this.ownerUsername()) fail('اسم الدخول هذا محجوز لحساب المالك.');
      if (users.some((u) => u.username === username && u.id !== id)) fail('اسم الدخول مستخدم لموظف آخر.');
      const name = str(input.name, 60, false);
      if (mbLen(name) < 2) fail('اسم الموظف مطلوب (حتى 60 حرفاً).');
      const title = str(input.title, 40, false, 'المسمى الوظيفي');
      if (index < 0 || password !== '') {
        const problem = passwordProblem(password, username);
        if (problem !== null) fail(problem);
      }
      const active = !(input.active === false);
      const permissions = cleanPermissions(input.permissions);
      const now = new Date().toISOString();

      if (index >= 0) {
        const u = users[index];
        // Suspending an account or changing its password ends its sessions.
        const kick = password !== '' || (Boolean(u.active) && !active);
        Object.assign(u, { username, name, title, permissions, active, updatedAt: now });
        if (password !== '') u.hash = newHash;
        if (kick) u.ver = Number(u.ver) + 1;
      } else {
        if (users.length >= MAX_STAFF) fail(`وصلت للحد الأقصى لفريق العمل (${MAX_STAFF} حساباً).`);
        users.push({
          id: `u-${randomBytes(6).toString('hex')}`,
          username,
          name,
          title,
          permissions,
          active,
          createdAt: now,
          ver: 1,
          hash: newHash,
        });
      }
      await this.repo.save(users);
      return users.map(toPublic);
    });
  }

  async remove(id: unknown): Promise<StaffPublic[]> {
    const wanted = typeof id === 'string' ? id : '';
    const rest = await this.store.transaction(async () => {
      const users = await this.repo.list();
      const kept = users.filter((u) => u.id !== wanted);
      if (kept.length === users.length) fail('الموظف غير موجود.', 404);
      await this.repo.save(kept);
      return kept;
    });
    await this.sessions.destroyAllFor(wanted);
    return rest.map(toPublic);
  }
}
