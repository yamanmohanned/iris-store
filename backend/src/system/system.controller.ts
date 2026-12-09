import { Controller, Inject, Post, Req } from '@nestjs/common';
import { Access } from '../common/access.js';
import { ok } from '../common/fail.js';
import { BODY_MAX, clientIp, readJsonBody, type Req as R } from '../common/http.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { SystemService } from './system.service.js';

@Controller('api/system')
export class SystemController {
  constructor(
    private readonly system: SystemService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('reset')
  @Access('owner')
  async reset(@Req() req: R) {
    return ok(await this.system.reset(clientIp(req, this.config), () => readJsonBody(req, BODY_MAX)));
  }
}
