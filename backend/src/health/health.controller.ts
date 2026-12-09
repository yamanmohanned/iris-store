import { Controller, Get, Inject, Req } from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { Access } from '../common/access.js';
import { ok } from '../common/fail.js';
import { clientIp, type Req as R } from '../common/http.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DOCUMENT_STORE, type DocumentStore } from '../storage/document-store.js';
import { UPLOAD_LIMITS, UploadsService } from '../uploads/uploads.service.js';

@Controller('api/health')
export class HealthController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DOCUMENT_STORE) private readonly store: DocumentStore,
    private readonly catalog: CatalogService,
    private readonly auth: AuthService,
    private readonly uploads: UploadsService,
  ) {}

  /** Readiness for the owner/ops (PHP `route_health`). Reveals no runtime version. */
  @Get()
  @Access('public')
  async health(@Req() req: R) {
    return ok({
      server: 'nestjs',
      writable: await this.store.writable(),
      uploads: await this.uploads.uploadsWritable(),
      catalog: await this.catalog.source(),
      passwordSet: await this.auth.passwordConfigured(),
      instagram: true,
      limits: UPLOAD_LIMITS,
      siteUrl: this.config.siteUrl,
      // If every device shows the same address the site is behind a proxy: set IRIS_TRUSTED_IP_HEADER.
      clientIp: clientIp(req, this.config),
    });
  }
}
