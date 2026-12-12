import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';

const OPTIONS = { type: argon2.argon2id as 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

/** Argon2id؛ التجزئة المحفوظة بمعاملات أضعف تُرقّى عند أول دخول. */
@Injectable()
export class PasswordService {
  private dummy: Promise<string> | null = null;

  hash(password: string): Promise<string> {
    return argon2.hash(password, OPTIONS);
  }

  verify(hash: string, password: string): Promise<boolean> {
    return argon2.verify(hash, password).catch(() => false);
  }

  needsRehash(hash: string): boolean {
    return argon2.needsRehash(hash, OPTIONS);
  }

  /** نفس زمن التحقق تقريباً حتى لا يُعرف وجود الاسم من سرعة الرد. */
  async verifyDummy(password: string): Promise<void> {
    this.dummy ??= this.hash('timing-only-password');
    await this.verify(await this.dummy, password);
  }
}
