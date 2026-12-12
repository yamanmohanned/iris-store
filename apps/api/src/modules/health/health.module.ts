import { Controller, Get, Inject, Module } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { DomainError } from '@iris/shared';
import { access, constants, mkdir } from 'node:fs/promises';
import { ENV, type Env } from '../../config/config.module.js';
import { DB, type Db } from '../../database/database.module.js';
import { Public } from '../auth/access.js';

@ApiTags('health')
@SkipThrottle()
@Controller('health')
class HealthController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @Get('live')
  @ApiOperation({ summary: 'العملية تعمل' })
  live() {
    return { status: 'up' };
  }

  @Public()
  @Get('ready')
  @ApiOperation({ summary: 'قاعدة البيانات تجيب ومجلد الرفع قابل للكتابة' })
  async ready() {
    try {
      await this.db.$queryRaw`SELECT 1`;
      await mkdir(this.env.uploadDir, { recursive: true });
      await access(this.env.uploadDir, constants.W_OK);
    } catch {
      throw new DomainError('الخدمة غير جاهزة.', 503);
    }
    return { status: 'ready' };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
