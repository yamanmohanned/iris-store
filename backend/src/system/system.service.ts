import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { blankCatalog } from '../catalog/catalog-sanitizer.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { fail, type Json } from '../common/fail.js';
import { sleep } from '../common/http.js';
import { RateLimiter } from '../rate-limit/rate-limiter.service.js';
import { DOCUMENT_STORE, type DocumentStore } from '../storage/document-store.js';
import { UploadsService } from '../uploads/uploads.service.js';

export const RESET_PHRASE = 'إعادة ضبط المتجر';

@Injectable()
export class SystemService {
  constructor(
    @Inject(DOCUMENT_STORE) private readonly store: DocumentStore,
    private readonly auth: AuthService,
    private readonly catalog: CatalogService,
    private readonly uploads: UploadsService,
    private readonly limiter: RateLimiter,
  ) {}

  /** Owner-only reset. The attempt is counted before it is checked and cleared on success (like login). */
  async reset(ip: string, readBody: () => Promise<Json>): Promise<Json> {
    if (!this.limiter.allow('reset', ip, 5, 15 * 60)) fail('محاولات كثيرة. حاول بعد 15 دقيقة.', 429);
    const body = await readBody();
    const mode = body.mode === 'starter' ? 'starter' : 'empty';
    const confirm = (typeof body.confirm === 'string' ? body.confirm : '').replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
    if (confirm !== RESET_PHRASE) fail(`اكتب العبارة «${RESET_PHRASE}» كما هي للتأكيد.`);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!(await this.auth.ownerPasswordMatches(password))) {
      await sleep(400);
      // 403, not 401: the session is still valid, only the typed password is wrong
      fail('كلمة المرور غير صحيحة.', 403);
    }
    this.limiter.reset('reset', ip);

    await this.store.transaction(async () => {
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
      await this.store.write(`backups/reset-${stamp}-${randomBytes(2).toString('hex')}`, {
        at: new Date().toISOString(),
        mode,
        catalog: (await this.store.read('catalog')) ?? null,
        orders: (await this.store.read('orders')) ?? null,
        users: (await this.store.read('users')) ?? null,
      });
      for (const name of ['orders', 'users', 'instagram']) await this.store.remove(name);
      await this.uploads.purge();
      if (mode === 'empty') await this.store.write('catalog', blankCatalog(this.catalog.defaults));
      else await this.store.remove('catalog');
    });
    return { catalog: await this.catalog.current(), mode };
  }
}
