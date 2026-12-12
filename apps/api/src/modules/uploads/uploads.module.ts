import { Controller, Global, HttpCode, Inject, Module, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { allows, DomainError } from '@iris/shared';
import { CanAny, CurrentAdmin } from '../auth/access.js';
import { FORBIDDEN } from '../auth/auth.guard.js';
import type { Actor } from '../auth/sessions.js';
import { LIMITS, parseKind } from './sniff.js';
import { StorageService } from './storage.service.js';

@ApiTags('uploads')
@Controller('admin/uploads')
class UploadsController {
  constructor(@Inject(StorageService) private readonly storage: StorageService) {}

  @Post()
  @HttpCode(200)
  @CanAny([
    { section: 'products', level: 'edit' },
    { section: 'categories', level: 'edit' },
    { section: 'settings', level: 'edit' },
  ])
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: LIMITS.video, files: 1, fields: 0 } }))
  @ApiConsumes('multipart/form-data')
  @ApiQuery({ name: 'kind', enum: ['image', 'logo', 'font', 'video'], required: false })
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } }, required: ['file'] } })
  @ApiOperation({ summary: 'رفع صورة أو شعار أو خط أو فيديو' })
  async upload(@CurrentAdmin() actor: Actor, @UploadedFile() file: Express.Multer.File | undefined, @Query('kind') rawKind?: string) {
    const kind = parseKind(rawKind);
    // الخط والشعار للإعدادات، والصور والفيديو للمنتجات (والصور للأقسام أيضاً)
    const section = kind === 'logo' || kind === 'font' ? 'settings' : 'products';
    if (!allows(actor.permissions, section, 'edit') && !(kind === 'image' && allows(actor.permissions, 'categories', 'edit'))) {
      throw new DomainError(FORBIDDEN, 403);
    }
    if (!file) throw new DomainError('لم يصل أي ملف.');
    return { url: await this.storage.store(file.buffer, kind) };
  }
}

@Global()
@Module({ controllers: [UploadsController], providers: [StorageService], exports: [StorageService] })
export class UploadsModule {}
