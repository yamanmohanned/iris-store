import { createHash, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';

const BCRYPT = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

/**
 * bcrypt hashing compatible with PHP `password_hash`/`password_verify`:
 * hashes written here carry the `$2y$` prefix PHP uses, so a rollback to PHP keeps every password working.
 */
@Injectable()
export class PasswordService {
  private dummy: Promise<string> | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async hash(password: string): Promise<string> {
    const h = await bcrypt.hash(password, this.config.bcryptCost);
    return h.replace(/^\$2[ab]\$/, '$2y$');
  }

  static isHash(value: string): boolean {
    return BCRYPT.test(value);
  }

  async verify(password: string, hash: string): Promise<boolean> {
    if (!BCRYPT.test(hash)) return false;
    return bcrypt.compare(password, hash);
  }

  /** Constant-time comparison for the plain-text password configured in the environment. */
  plainEquals(expected: string, given: string): boolean {
    const a = createHash('sha256').update(expected).digest();
    const b = createHash('sha256').update(given).digest();
    return timingSafeEqual(a, b);
  }

  /** Burns about the same time as a real verification so an unknown username cannot be told apart by response time. */
  async burn(password: string): Promise<void> {
    this.dummy ??= bcrypt.hash('timing-only', this.config.bcryptCost);
    await bcrypt.compare(password, await this.dummy);
  }
}
