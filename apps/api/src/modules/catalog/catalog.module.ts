import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Module, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  brandingSchema,
  type Branding,
  categorySchema,
  type Category,
  cleanCategory,
  cleanProduct,
  couponCheckSchema,
  DomainError,
  MAX_PRODUCTS,
  productSchema,
  type Product,
  reorderSchema,
  storeSettingsSchema,
  type StoreSettings,
} from '@iris/shared';
import type { Request } from 'express';
import { clientIp } from '../../common/client.js';
import { ApiZod, zod } from '../../common/zod.js';
import { Can, CurrentAdmin, Public } from '../auth/access.js';
import type { Actor } from '../auth/sessions.js';
import { CatalogService } from './catalog.service.js';
import { CategoriesService } from './categories.service.js';
import { ProductsService } from './products.service.js';
import { SettingsService } from './settings.service.js';

/** جسم التعديل الجزئي كما وصل؛ يُنظَّف بعد دمجه مع النسخة المحفوظة. */
const patchBody = (body: unknown): Record<string, unknown> => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new DomainError('بيانات غير صالحة.');
  return body as Record<string, unknown>;
};

@ApiTags('storefront')
@Controller()
class StorefrontController {
  constructor(
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}

  @Public()
  @Get('catalog')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'الأقسام والمنتجات والإعدادات الظاهرة للزوار' })
  async publicCatalog() {
    return { catalog: await this.catalog.publicCatalog() };
  }

  @Public()
  @Post('coupons/check')
  @HttpCode(200)
  @ApiZod(couponCheckSchema)
  checkCoupon(@Body(zod(couponCheckSchema)) body: { code: string }, @Req() req: Request) {
    return this.settings.checkCoupon(body.code, clientIp(req));
  }
}

@ApiTags('catalog (admin)')
@Controller('admin/catalog')
class AdminCatalogController {
  constructor(
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(ProductsService) private readonly products: ProductsService,
  ) {}

  /** أي حساب في اللوحة يقرأ الكتالوج كاملاً (بما فيه المسودات). */
  @Get()
  async get() {
    return { catalog: await this.catalog.adminCatalog() };
  }

  @Post('import')
  @HttpCode(200)
  @Can('products', 'edit')
  @ApiOperation({ summary: 'إضافة دفعة أقسام ومنتجات (الاستيراد من إنستغرام)' })
  async import(@Body() body: unknown, @CurrentAdmin() actor: Actor) {
    const data = patchBody(body);
    const categories = Array.isArray(data.categories) ? data.categories : [];
    const products = Array.isArray(data.products) ? data.products : [];
    if (products.length > MAX_PRODUCTS) throw new DomainError(`عدد المنتجات أكبر من المسموح (${MAX_PRODUCTS}).`);
    return {
      catalog: await this.products.importMany(
        categories.map((c, i) => cleanCategory(c, `القسم رقم ${i + 1}`)),
        products.map((p, i) => cleanProduct(p, i + 1)),
        actor,
      ),
    };
  }
}

@ApiTags('categories')
@Controller('admin/categories')
class CategoriesController {
  constructor(@Inject(CategoriesService) private readonly categories: CategoriesService) {}

  @Post()
  @HttpCode(200)
  @Can('categories', 'edit')
  @ApiZod(categorySchema)
  async create(@Body(zod(categorySchema)) body: Category) {
    return { catalog: await this.categories.create(body) };
  }

  @Put('order')
  @Can('categories', 'edit')
  @ApiZod(reorderSchema)
  async reorder(@Body(zod(reorderSchema)) body: { ids: string[] }) {
    return { catalog: await this.categories.reorder(body.ids) };
  }

  @Patch(':slug')
  @Can('categories', 'edit')
  async update(@Param('slug') slug: string, @Body() body: unknown) {
    return { catalog: await this.categories.update(slug, patchBody(body)) };
  }

  @Delete(':slug')
  @Can('categories', 'edit')
  @ApiQuery({ name: 'moveTo', required: false, description: 'قسم تُنقل إليه المنتجات قبل الحذف' })
  async remove(@Param('slug') slug: string, @CurrentAdmin() actor: Actor, @Query('moveTo') moveTo?: string) {
    return { catalog: await this.categories.remove(slug, moveTo, actor) };
  }
}

@ApiTags('products')
@Controller('admin/products')
class ProductsController {
  constructor(@Inject(ProductsService) private readonly products: ProductsService) {}

  @Post()
  @HttpCode(200)
  @Can('products', 'edit')
  @ApiZod(productSchema)
  async create(@Body(zod(productSchema)) body: Product) {
    return { catalog: await this.products.create(body) };
  }

  @Put('order')
  @Can('products', 'edit')
  @ApiZod(reorderSchema)
  async reorder(@Body(zod(reorderSchema)) body: { ids: string[] }) {
    return { catalog: await this.products.reorder(body.ids) };
  }

  @Patch(':id')
  @Can('products', 'edit')
  @ApiOperation({ summary: 'تعديل جزئي: أرسل الحقول المتغيرة فقط' })
  async update(@Param('id') id: string, @Body() body: unknown) {
    return { catalog: await this.products.update(id, patchBody(body)) };
  }

  @Delete(':id')
  @Can('products', 'edit')
  async remove(@Param('id') id: string) {
    return { catalog: await this.products.remove(id) };
  }
}

@ApiTags('settings')
@Controller('admin/settings')
class SettingsController {
  constructor(@Inject(SettingsService) private readonly settings: SettingsService) {}

  @Put('store')
  @Can('settings', 'edit')
  @ApiZod(storeSettingsSchema)
  async store(@Body(zod(storeSettingsSchema)) body: Omit<StoreSettings, 'branding'>) {
    return { catalog: await this.settings.updateStore(body) };
  }

  @Put('branding')
  @Can('settings', 'edit')
  @ApiZod(brandingSchema)
  async branding(@Body(zod(brandingSchema)) body: Branding) {
    return { catalog: await this.settings.updateBranding(body) };
  }
}

@Module({
  controllers: [StorefrontController, AdminCatalogController, CategoriesController, ProductsController, SettingsController],
  providers: [CatalogService, CategoriesService, ProductsService, SettingsService],
  exports: [CatalogService],
})
export class CatalogModule {}
