import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { DOCUMENT_STORE } from './document-store.js';
import { FileDocumentStore } from './file-document-store.js';

@Global()
@Module({
  providers: [{ provide: DOCUMENT_STORE, useFactory: (config: AppConfig) => new FileDocumentStore(config.dataDir), inject: [APP_CONFIG] }],
  exports: [DOCUMENT_STORE],
})
export class StorageModule {}
