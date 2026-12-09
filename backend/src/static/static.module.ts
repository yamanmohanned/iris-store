import { Global, Module } from '@nestjs/common';
import { WebAssets } from './web-assets.service.js';

@Global()
@Module({ providers: [WebAssets], exports: [WebAssets] })
export class StaticModule {}
