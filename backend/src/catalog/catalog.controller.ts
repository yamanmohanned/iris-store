import { Controller, Get, Post, Req } from '@nestjs/common';
import { Access } from '../common/access.js';
import { fail, ok } from '../common/fail.js';
import { readJsonBody, type Req as R } from '../common/http.js';
import { isArr } from '../common/validators.js';
import { CatalogService } from './catalog.service.js';

@Controller('api/catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @Access('public')
  async get() {
    return ok({ catalog: await this.catalog.current() });
  }

  @Post('save')
  @Access('catalogEdit')
  async save(@Req() req: R) {
    const body = await readJsonBody(req);
    if (!isArr(body.catalog)) fail('لم تصل بيانات الكتالوج.');
    return ok({ catalog: await this.catalog.save(req.actor!, body.catalog as Record<string, unknown>) });
  }
}
