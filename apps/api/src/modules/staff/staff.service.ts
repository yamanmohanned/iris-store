import { Inject, Injectable } from '@nestjs/common';
import { DomainError, MAX_STAFF, passwordProblem, type StaffFields } from '@iris/shared';
import { randomHex } from '../../common/crypto.js';
import { DB, type Db } from '../../database/database.module.js';
import { PasswordService } from '../auth/passwords.js';
import { permissionColumns, staffMemberOf } from '../auth/profile.js';

/** حسابات فريق العمل (للمالك وحده). حساب المالك لا يظهر هنا ولا يُعدَّل من هنا. */
@Injectable()
export class StaffService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(PasswordService) private readonly passwords: PasswordService,
  ) {}

  async list() {
    const [users, owner] = await Promise.all([
      this.db.user.findMany({ where: { role: 'staff' }, orderBy: { createdAt: 'asc' } }),
      this.db.user.findFirst({ where: { role: 'owner' }, select: { username: true } }),
    ]);
    return { users: users.map(staffMemberOf), owner: { username: owner?.username ?? '' } };
  }

  async create(input: StaffFields) {
    await this.checkUsername(input.username);
    const problem = passwordProblem(input.password, input.username);
    if (problem) throw new DomainError(problem);
    if ((await this.db.user.count({ where: { role: 'staff' } })) >= MAX_STAFF) {
      throw new DomainError(`وصلت للحد الأقصى لفريق العمل (${MAX_STAFF} حساباً).`);
    }
    await this.db.user.create({
      data: {
        id: `u-${randomHex(6)}`,
        username: input.username,
        name: input.name,
        title: input.title,
        role: 'staff',
        active: input.active,
        passwordHash: await this.passwords.hash(input.password),
        ...permissionColumns(input.permissions),
      },
    });
    return this.list();
  }

  async update(id: string, input: StaffFields) {
    const existing = await this.db.user.findFirst({ where: { id, role: 'staff' } });
    if (!existing) throw new DomainError('الموظف غير موجود.', 404);
    await this.checkUsername(input.username, id);
    let passwordHash: string | undefined;
    if (input.password) {
      const problem = passwordProblem(input.password, input.username);
      if (problem) throw new DomainError(problem);
      passwordHash = await this.passwords.hash(input.password);
    }
    // تغيير كلمة المرور أو الإيقاف يُنهي جلسات الموظف فوراً
    const kick = Boolean(passwordHash) || (existing.active && !input.active);
    await this.db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          username: input.username,
          name: input.name,
          title: input.title,
          active: input.active,
          updatedAt: new Date(),
          ...permissionColumns(input.permissions),
          ...(passwordHash ? { passwordHash } : {}),
          ...(kick ? { sessionVersion: { increment: 1 } } : {}),
        },
      });
      if (kick) await tx.session.deleteMany({ where: { userId: id } });
    });
    return this.list();
  }

  async remove(id: string) {
    const { count } = await this.db.user.deleteMany({ where: { id, role: 'staff' } });
    if (!count) throw new DomainError('الموظف غير موجود.', 404);
    return this.list();
  }

  private async checkUsername(username: string, self?: string): Promise<void> {
    const other = await this.db.user.findUnique({ where: { username } });
    if (!other || other.id === self) return;
    throw new DomainError(other.role === 'owner' ? 'اسم الدخول هذا محجوز لحساب المالك.' : 'اسم الدخول مستخدم لموظف آخر.', 409);
  }
}
