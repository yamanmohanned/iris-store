import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { CsrfGuard } from './common/csrf.guard.js';
import { EnvelopeInterceptor } from './common/envelope.interceptor.js';
import { ErrorsFilter } from './common/errors.filter.js';
import { loggerOptions } from './common/logging.js';
import { RateLimitModule } from './common/rate-limit.service.js';
import { ConfigModule, ENV, type Env } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { InstagramModule } from './modules/instagram/instagram.module.js';
import { NotificationsModule } from './modules/notifications/notifications.service.js';
import { SmsModule } from './modules/sms/sms.service.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { StaffModule } from './modules/staff/staff.module.js';
import { SystemModule } from './modules/system/system.module.js';
import { UploadsModule } from './modules/uploads/uploads.module.js';

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({ imports: [ConfigModule], inject: [ENV], useFactory: (env: Env) => loggerOptions(env) }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ENV],
      useFactory: (env: Env) => ({ throttlers: [{ ttl: 60_000, limit: env.THROTTLE_LIMIT }] }),
    }),
    DatabaseModule,
    RateLimitModule,
    // قبل بقية الوحدات: حارس الجلسة يُسجَّل بعد حارسَي المعدل وCSRF المسجلين هنا
    UploadsModule,
    NotificationsModule,
    SmsModule,
    AuthModule,
    HealthModule,
    CatalogModule,
    OrdersModule,
    AnalyticsModule,
    StaffModule,
    InstagramModule,
    SystemModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
    { provide: APP_FILTER, useClass: ErrorsFilter },
  ],
})
export class AppModule {}
