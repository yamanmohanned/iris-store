import { Controller, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import fs from 'node:fs/promises';
import { Access } from '../common/access.js';
import { allows } from '../auth/permissions.js';
import type { Actor } from '../auth/auth.types.js';
import { fail, ok } from '../common/fail.js';
import { CurrentActor } from '../common/current-actor.js';
import { parseKind, UploadsService } from './uploads.service.js';

@Controller('api/upload')
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post()
  @Access('catalogEdit')
  @UseInterceptors(FileInterceptor('file'))
  async upload(@CurrentActor() actor: Actor, @Query('kind') rawKind: string, @UploadedFile() file?: Express.Multer.File) {
    try {
      const kind = parseKind(rawKind);
      const section = kind === 'logo' || kind === 'font' ? 'settings' : 'products';
      if (!allows(actor.permissions, section, 'edit') && !(kind === 'image' && allows(actor.permissions, 'categories', 'edit'))) {
        fail('لا تملك صلاحية رفع هذا النوع من الملفات.', 403);
      }
      if (!file) fail('لم يصل أي ملف. إن كان فيديو كبيراً فقد يتجاوز حد الاستضافة.');
      return ok({ url: await this.uploads.store(file.path, kind) });
    } catch (e) {
      if (file?.path) await fs.rm(file.path, { force: true });
      throw e;
    }
  }
}
