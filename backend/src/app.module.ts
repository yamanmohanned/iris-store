import { DynamicModule, Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuthCoreModule } from './auth/auth-core.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { AccessGuard } from './common/access.js';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';
import { APP_CONFIG, type AppConfig } from './config/app-config.js';
import { HTTP_FETCH, type FetchLike } from './instagram/http-client.js';
import { HealthModule } from './health/health.module.js';
import { InstagramModule } from './instagram/instagram.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { SeoModule } from './seo/seo.module.js';
import { StaticModule } from './static/static.module.js';
import { StorageModule } from './storage/storage.module.js';
import { SystemModule } from './system/system.module.js';
import { UploadsModule } from './uploads/uploads.module.js';
import { UsersModule } from './users/users.module.js';

export interface AppOptions {
  /** Outbound HTTP (Instagram). Defaults to the global fetch; tests and the dev server inject a fake Graph API. */
  fetch?: FetchLike;
}

@Global()
@Module({})
class ConfigModule {
  static forRoot(config: AppConfig, options: AppOptions): DynamicModule {
    return {
      module: ConfigModule,
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: HTTP_FETCH, useValue: options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args)) },
      ],
      exports: [APP_CONFIG, HTTP_FETCH],
    };
  }
}

@Module({})
export class AppModule {
  static forRoot(config: AppConfig, options: AppOptions = {}): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(config, options),
        StorageModule,
        AuthCoreModule,
        NotificationsModule,
        StaticModule,
        UploadsModule,
        AuthModule,
        UsersModule,
        CatalogModule,
        OrdersModule,
        InstagramModule,
        SystemModule,
        HealthModule,
        SeoModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AccessGuard },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
    };
  }
}
