import { Global, Module } from '@nestjs/common';
import { RateLimiter } from '../rate-limit/rate-limiter.service.js';
import { UsersRepository } from '../users/users.repository.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';

/** Building blocks shared by auth and the team screen (kept separate to avoid a circular module import). */
@Global()
@Module({
  providers: [PasswordService, SessionService, UsersRepository, RateLimiter],
  exports: [PasswordService, SessionService, UsersRepository, RateLimiter],
})
export class AuthCoreModule {}
