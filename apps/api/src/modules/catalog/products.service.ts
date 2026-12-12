import { Inject, Injectable } from '@nestjs/common';
import { categoryColumns, productColumns, productMediaRows, readProduct, type Tx } from '@iris/database';
import { allows, type Category, cleanProduct, DomainError, MAX_CATEGORIES, MAX_PRODUCTS, type Product } from '@iris/shared';
import type { Actor } from '../auth/sessions.js';
import { FORBIDDEN } from '../auth/auth.guard.js';
import { CatalogService } from './catalog.service.js';

const STALE = 'تغيّرت المنتجات منذ فتحت الصفحة. حدّثها وحاول مجدداً.';

@Injectable()
export class ProductsService {
  constructor(@Inject(CatalogService) private readonly catalog: CatalogService) {}

  create(product: Product) {
    return this.catalog.change((tx) => this.insert(tx, [product]));
  }

  /** استيراد دفعة (من إنستغرام): أقسام جديدة ومنتجاتها معاً أو لا شيء. */
  importMany(categories: Category[], products: Product[], actor: Actor) {
    if (categories.length && !allows(actor.permissions, 'categories', 'edit')) throw new DomainError(FORBIDDEN, 403);
    return this.catalog.change(async (tx) => {
      if (categories.length) {
        if ((await tx.category.count()) + categories.length > MAX_CATEGORIES) {
          throw new DomainError(`عدد الأقسام أكبر من المسموح (${MAX_CATEGORIES}).`);
        }
        let position = (await tx.category.aggregate({ _max: { position: true } }))._max.position ?? -1;
        for (const c of categories) {
          if (await tx.category.findUnique({ where: { slug: c.slug } })) throw new DomainError(`معرّف القسم «${c.slug}» مكرر.`, 409);
          await tx.category.create({ data: { slug: c.slug, ...categoryColumns(c), position: ++position } });
        }
      }
      await this.insert(tx, products);
    });
  }

  /**
   * تعديل جزئي: الحقول المرسلة فقط. صف المنتج يُقفل أثناء الدمج حتى لا يمحو التعديلُ
   * كميةً حجزها طلب وصل في اللحظة نفسها (الكمية تتغير فقط إن أُرسلت).
   */
  update(id: string, patch: Record<string, unknown>) {
    return this.catalog.change(async (tx) => {
      await tx.$queryRaw`SELECT id FROM products WHERE id = ${id} FOR UPDATE`;
      const current = await readProduct(tx, id);
      if (!current) throw new DomainError('المنتج غير موجود.', 404);
      const next = cleanProduct({ ...current, ...patch, id });
      const categoryId = await this.categoryId(tx, next);
      await this.checkSlug(tx, next, id);
      await tx.productMedia.deleteMany({ where: { productId: id } });
      await tx.product.update({
        where: { id },
        data: { categoryId, ...productColumns(next), media: { create: productMediaRows(next) } },
      });
    });
  }

  remove(id: string) {
    return this.catalog.change(async (tx) => {
      const { count } = await tx.product.deleteMany({ where: { id } });
      if (!count) throw new DomainError('المنتج غير موجود.', 404);
    });
  }

  /** يعيد ترتيب المنتجات المذكورة ضمن المواضع التي تشغلها (مثلاً تبديل منتجين داخل قسم). */
  reorder(ids: string[]) {
    return this.catalog.change(async (tx) => {
      const rows = await tx.product.findMany({ where: { id: { in: ids } }, select: { id: true, position: true } });
      if (rows.length !== ids.length || new Set(ids).size !== ids.length) throw new DomainError(STALE, 409);
      const positions = rows.map((r) => r.position).sort((a, b) => a - b);
      for (const [i, id] of ids.entries()) await tx.product.update({ where: { id }, data: { position: positions[i] } });
    });
  }

  private async insert(tx: Tx, products: Product[]): Promise<void> {
    if (!products.length) throw new DomainError('لا توجد منتجات للإضافة.');
    if ((await tx.product.count()) + products.length > MAX_PRODUCTS) {
      throw new DomainError(`عدد المنتجات أكبر من المسموح (${MAX_PRODUCTS}).`);
    }
    let position = (await tx.product.aggregate({ _max: { position: true } }))._max.position ?? -1;
    for (const p of products) {
      if (await tx.product.findUnique({ where: { id: p.id }, select: { id: true } })) {
        throw new DomainError(`معرّف المنتج «${p.name}» غير صالح أو مكرر.`, 409);
      }
      const categoryId = await this.categoryId(tx, p);
      await this.checkSlug(tx, p);
      await tx.product.create({
        data: { id: p.id, categoryId, position: ++position, ...productColumns(p), media: { create: productMediaRows(p) } },
      });
    }
  }

  private async categoryId(tx: Tx, p: Product): Promise<number> {
    const category = await tx.category.findUnique({ where: { slug: p.category }, select: { id: true } });
    if (!category) throw new DomainError(`قسم المنتج «${p.name}» غير موجود.`);
    return category.id;
  }

  private async checkSlug(tx: Tx, p: Product, self?: string): Promise<void> {
    const other = await tx.product.findUnique({ where: { slug: p.slug }, select: { id: true } });
    if (other && other.id !== self) throw new DomainError(`رابط المنتج «${p.name}» مكرر مع منتج آخر.`, 409);
  }
}
