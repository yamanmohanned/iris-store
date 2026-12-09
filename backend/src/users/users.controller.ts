import { Controller, Get, Post, Req } from '@nestjs/common';
import { Access } from '../common/access.js';
import { ok } from '../common/fail.js';
import { readJsonBody, type Req as R } from '../common/http.js';
import { isArr } from '../common/validators.js';
import { UsersService } from './users.service.js';

@Controller('api/users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Access('owner')
  async list() {
    return ok({ users: await this.users.list(), owner: { username: this.users.ownerUsername() } });
  }

  @Post('save')
  @Access('owner')
  async save(@Req() req: R) {
    const body = await readJsonBody(req);
    return ok({ users: await this.users.save(isArr(body.user) ? (body.user as Record<string, unknown>) : {}) });
  }

  @Post('delete')
  @Access('owner')
  async remove(@Req() req: R) {
    const body = await readJsonBody(req);
    return ok({ users: await this.users.remove(body.id) });
  }
}
