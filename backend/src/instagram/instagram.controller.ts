import { Controller, Get, Post, Query, Req } from '@nestjs/common';
import { Access } from '../common/access.js';
import { ok } from '../common/fail.js';
import { readJsonBody, type Req as R } from '../common/http.js';
import { InstagramService } from './instagram.service.js';

@Controller('api/instagram')
export class InstagramController {
  constructor(private readonly ig: InstagramService) {}

  @Get('status')
  @Access({ section: 'products', level: 'edit' })
  async status() {
    return ok(await this.ig.status());
  }

  @Post('connect')
  @Access('owner')
  async connect(@Req() req: R) {
    return ok(await this.ig.connect((await readJsonBody(req)).token));
  }

  @Post('disconnect')
  @Access('owner')
  async disconnect() {
    await this.ig.disconnect();
    return ok({ connected: false });
  }

  @Get('media')
  @Access({ section: 'products', level: 'edit' })
  async media(@Query('after') after?: string) {
    return ok(await this.ig.media(after ?? ''));
  }

  @Post('fetch')
  @Access({ section: 'products', level: 'edit' })
  async fetchPost(@Req() req: R) {
    return ok(await this.ig.fetchPost(await readJsonBody(req)));
  }
}
