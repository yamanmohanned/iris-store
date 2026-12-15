import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController, SetupController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { PasswordService } from './passwords.js';
import { SessionService } from './sessions.js';
import { SetupService } from './setup.service.js';

@Global()
@Module({
  controllers: [AuthController, SetupController],
  providers: [
    AuthService,
    PasswordResetService,
    PasswordService,
    SessionService,
    SetupService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [PasswordService, SessionService, SetupService],
})
export class AuthModule {}
