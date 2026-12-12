import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '@iris/shared';
import { imageSize } from 'image-size';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomHex } from '../../common/crypto.js';
import { ENV, type Env } from '../../config/config.module.js';
import { LIMITS, MB, sniff, type UploadKind, WRONG_TYPE, familyOfKind } from './sniff.js';

/** يحفظ الملفات المرفوعة تحت UPLOAD_DIR بأسماء عشوائية؛ النوع من محتوى الملف لا من اسمه. */
@Injectable()
export class StorageService {
  constructor(@Inject(ENV) private readonly env: Env) {}

  /** يعيد الرابط العام /uploads/… */
  async store(data: Buffer, kind: UploadKind, maxBytes?: number, options: { allowAbove?: boolean } = {}): Promise<string> {
    const family = familyOfKind(kind);
    const found = sniff(data);
    if (!found || found.family !== family) throw new DomainError(WRONG_TYPE[kind]);
    if (family === 'image' && !isImage(data)) throw new DomainError(WRONG_TYPE[kind]);
    // الرفع اليدوي محدود بحد النوع؛ التنزيل من إنستغرام يمرر حده الخاص (صور أكبر)
    const limit = options.allowAbove && maxBytes ? maxBytes : Math.min(LIMITS[family], maxBytes ?? LIMITS[family]);
    if (data.length > limit) throw new DomainError(`حجم الملف أكبر من ${Math.floor(limit / MB)} ميغابايت.`, 413);
    const now = new Date();
    const dir = family === 'font' ? 'fonts' : `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const name = `${randomHex(10)}.${found.ext}`;
    await mkdir(join(this.env.uploadDir, dir), { recursive: true });
    await writeFile(join(this.env.uploadDir, dir, name), data, { flag: 'wx' });
    return `/uploads/${dir}/${name}`;
  }
}

function isImage(data: Buffer): boolean {
  try {
    const size = imageSize(data);
    return !!size.width && !!size.height;
  } catch {
    return false;
  }
}
