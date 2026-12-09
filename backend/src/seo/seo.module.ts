import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { StaticModule } from '../static/static.module.js';
import { SeoController } from './seo.controller.js';
import { SeoService } from './seo.service.js';

@Module({ imports: [CatalogModule, StaticModule], controllers: [SeoController], providers: [SeoService] })
export class SeoModule {}
