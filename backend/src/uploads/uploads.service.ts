import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { fail } from '../common/fail.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { hasImageDimensions, sniff, type Family } from './sniff.js';

export type UploadKind = 'image' | 'logo' | 'font' | 'video';
const MB = 1024 * 1024;
export const UPLOAD_LIMITS: Record<Family, number> = { image: 8 * MB, font: 5 * MB, video: 40 * MB };

const MESSAGES: Record<UploadKind, string> = {
  image: 'الملف ليس صورة مدعومة (JPG أو PNG أو WEBP).',
  logo: 'الشعار يجب أن يكون صورة PNG أو JPG أو WEBP.',
  font: 'ملف الخط غير مدعوم. استخدم WOFF2 أو WOFF أو TTF أو OTF.',
  video: 'الفيديو غير مدعوم. استخدم ملف MP4 أو WEBM.',
};

export const parseKind = (v: unknown): UploadKind => (v === 'logo' || v === 'font' || v === 'video' ? v : 'image');

@Injectable()
export class UploadsService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  get tmpDir(): string {
    return path.join(this.config.dataDir, 'tmp');
  }

  /**
   * Validates a temp file and moves it to uploads (PHP `iris_store_file`): kind must match the sniffed type,
   * images must decode, size limit per family, random name under uploads/YYYY/MM (fonts under uploads/fonts).
   * The temp file is always consumed. Returns the public URL.
   */
  async store(tmpPath: string, kind: UploadKind): Promise<string> {
    try {
      const family: Family = kind === 'logo' ? 'image' : kind;
      const handle = await fs.open(tmpPath, 'r');
      let head: Buffer;
      try {
        head = Buffer.alloc(16);
        const { bytesRead } = await handle.read(head, 0, 16, 0);
        head = head.subarray(0, bytesRead);
      } finally {
        await handle.close();
      }
      const found = sniff(head);
      if (!found || found.family !== family) fail(MESSAGES[kind]);
      const size = (await fs.stat(tmpPath)).size;
      if (family === 'image' && !hasImageDimensions(await fs.readFile(tmpPath), found.ext)) fail(MESSAGES[kind]);
      if (size > UPLOAD_LIMITS[family]) fail(`حجم الملف أكبر من ${Math.floor(UPLOAD_LIMITS[family] / MB)} ميغابايت.`);

      const now = new Date();
      const sub = family === 'font' ? 'fonts' : `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const dir = path.join(this.config.uploadsDir, ...sub.split('/'));
      try {
        await fs.mkdir(dir, { recursive: true });
      } catch {
        fail('تعذر إنشاء مجلد uploads. تأكد من صلاحيات الكتابة.', 500);
      }
      const name = `${randomBytes(10).toString('hex')}.${found.ext}`;
      const dest = path.join(dir, name);
      try {
        await fs.rename(tmpPath, dest);
      } catch {
        // different volume (e.g. a Docker volume for uploads)
        try {
          await fs.copyFile(tmpPath, dest);
          await fs.rm(tmpPath, { force: true });
        } catch {
          fail('تعذر حفظ الملف على الخادم.', 500);
        }
      }
      await fs.chmod(dest, 0o644).catch(() => undefined);
      return `/uploads/${sub}/${name}`;
    } finally {
      await fs.rm(tmpPath, { force: true });
    }
  }

  /** Deletes everything the owner uploaded; keeps the guard files PHP leaves in the uploads root. */
  async purge(dir = this.config.uploadsDir): Promise<void> {
    let entries: import('node:fs').Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (dir === this.config.uploadsDir && (e.name === '.htaccess' || e.name === 'index.html')) continue;
      if (e.isDirectory()) {
        await this.purge(p);
        await fs.rmdir(p).catch(() => undefined);
      } else {
        await fs.rm(p, { force: true });
      }
    }
  }

  async uploadsWritable(): Promise<boolean> {
    try {
      const target = await fs.stat(this.config.uploadsDir).then(() => this.config.uploadsDir, () => path.dirname(this.config.uploadsDir));
      await fs.access(target, (await import('node:fs')).constants.W_OK);
      return true;
    } catch {
      return false;
    }
  }
}
