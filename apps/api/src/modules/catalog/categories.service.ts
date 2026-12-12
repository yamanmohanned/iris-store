import { Inject, Injectable } from '@nestjs/common';
import { categoryColumns, toCategory } from '@iris/database';
import { allows, cleanCategory, type Category, DomainError, MAX_CATEGORIES } from '@iris/shared';
import type { Actor } from '../auth/sessions.js';
import { CatalogService } from './catalog.service.js';

const STALE = 'تغيّرت الأقسام منذ فتحت الصفحة. حدّثها وحاول مجدداً.';

@Injectable()
export class CategoriesService {
  constructor(@Inject(CatalogService) private readonly catalog: CatalogService) {}

  create(category: Category) {
    return this.catalog.change(async (tx) => {
      if ((await tx.category.count()) >= MAX_CATEGORIES) throw new DomainError(`عدد الأقسام أكبر من المسموح (${MAX_CATEGORIES}).`);
      if (await tx.category.findUnique({ where: { slug: category.slug } }))
        throw new DomainError(`معرّف القسم «${category.slug}» مكرر.`, 409);
      const last = await tx.category.aggregate({ _max: { position: true } });
      await tx.category.create({
        data: { slug: category.slug, ...categoryColumns(category), position: (last._max.position ?? -1) + 1 },
      });
    });
  }

  /** تعديل جزئي: الحقول المرسلة فقط (معرّف الرابط لا يتغير). */
  update(slug: string, patch: Record<string, unknown>) {
    return this.catalog.change(async (tx) => {
      const row = await tx.category.findUnique({ where: { slug } });
      if (!row) throw new DomainError('القسم غير موجود.', 404);
      const next = cleanCategory({ ...toCategory(row), ...patch, slug });
      await tx.category.update({ where: { id: row.id }, data: categoryColumns(next) });
    });
  }

  reorder(slugs: string[]) {
    return this.catalog.change(async (tx) => {
      const rows = await tx.category.findMany({ select: { id: true, slug: true } });
      const ids = new Map(rows.map((r) => [r.slug, r.id]));
      if (slugs.length !== rows.length || new Set(slugs).size !== slugs.length || slugs.some((s) => !ids.has(s))) {
        throw new DomainError(STALE, 409);
      }
      for (const [position, slug] of slugs.entries()) await tx.category.update({ where: { id: ids.get(slug)! }, data: { position } });
    });
  }

  /** حذف قسم فيه منتجات يتطلب صلاحية تعديل المنتجات وقسماً تُنقل إليه. */
  remove(slug: string, moveTo: string | undefined, actor: Actor) {
    return this.catalog.change(async (tx) => {
      const row = await tx.category.findUnique({ where: { slug }, include: { _count: { select: { products: true } } } });
      if (!row) throw new DomainError('القسم غير موجود.', 404);
      if (row._count.products > 0) {
        if (!allows(actor.permissions, 'products', 'edit')) {
          throw new DomainError('لا يمكن حذف قسم فيه منتجات دون صلاحية تعديل المنتجات. انقل منتجاته أولاً أو اطلب ذلك من المالك.', 403);
        }
        if (!moveTo || moveTo === slug) throw new DomainError('في هذا القسم منتجات. اختر قسماً تُنقل إليه قبل الحذف.', 409);
        const target = await tx.category.findUnique({ where: { slug: moveTo } });
        if (!target) throw new DomainError('القسم المختار للنقل غير موجود.', 404);
        await tx.product.updateMany({ where: { categoryId: row.id }, data: { categoryId: target.id } });
      }
      await tx.category.delete({ where: { id: row.id } });
    });
  }
}
