import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { Global, Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import path from 'node:path';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { UploadsController } from './uploads.controller.js';
import { UPLOAD_LIMITS, UploadsService } from './uploads.service.js';

@Global()
@Module({
  imports: [
    MulterModule.registerAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        // Temp files live next to the data, never inside the web-served uploads folder.
        storage: diskStorage({
          destination: (_req, _file, cb) => {
            const dir = path.join(config.dataDir, 'tmp');
            fs.mkdirSync(dir, { recursive: true });
            cb(null, dir);
          },
          filename: (_req, _file, cb) => cb(null, `up-${randomBytes(8).toString('hex')}.tmp`),
        }),
        limits: { fileSize: UPLOAD_LIMITS.video + 1, files: 1, fields: 8, parts: 10 },
      }),
    }),
  ],
  controllers: [UploadsController],
  providers: [UploadsService],
  exports: [UploadsService],
})
export class UploadsModule {}
