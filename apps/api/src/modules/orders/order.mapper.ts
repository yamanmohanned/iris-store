import type { Prisma } from '@iris/database';
import type { Order, OrderLine, TrackedOrder } from '@iris/shared';

export const orderInclude = { items: { orderBy: { position: 'asc' } } } satisfies Prisma.OrderInclude;
export type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    ...(row.updatedAt ? { updatedAt: row.updatedAt.toISOString() } : {}),
    status: row.status,
    customer: { name: row.customerName, phone: row.customerPhone, ...(row.customerEmail ? { email: row.customerEmail } : {}) },
    delivery: {
      governorate: row.governorate,
      district: row.district,
      neighborhood: row.neighborhood,
      landmark: row.landmark,
      ...(row.details ? { details: row.details } : {}),
      ...(row.notes ? { notes: row.notes } : {}),
    },
    payment: row.payment,
    lines: row.items.map((i): OrderLine => ({
      productId: i.productRef,
      name: i.name,
      sku: i.sku,
      image: i.image,
      qty: i.qty,
      price: i.price,
      ...(i.options ? { options: i.options as OrderLine['options'] } : {}),
    })),
    subtotal: row.subtotal,
    discount: row.discount,
    shipping: row.shipping,
    total: row.total,
    ...(row.couponCode ? { couponCode: row.couponCode } : {}),
  };
}

/** ما يعيده التتبع العام: بلا اسم الزبون ولا عنوانه ولا ملاحظاته. */
export function publicOrder(order: Order): TrackedOrder {
  const { customer: _customer, delivery: _delivery, ...rest } = order;
  return rest;
}
