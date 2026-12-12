import { Global, Inject, Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import { createDb, type Db } from '@iris/database';
import { ENV, type Env } from '../config/config.module.js';

export const DB = Symbol('DB');
export type { Db };

@Injectable()
class DbShutdown implements OnModuleDestroy {
  constructor(@Inject(DB) private readonly db: Db) {}
  async onModuleDestroy() {
    await this.db.$disconnect();
  }
}

@Global()
@Module({
  providers: [{ provide: DB, useFactory: (env: Env) => createDb(env.DATABASE_URL), inject: [ENV] }, DbShutdown],
  exports: [DB],
})
export class DatabaseModule {}
