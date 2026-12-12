/** مفاتيح بيانات لوحة الإدارة في TanStack Query. كلها تحت ['admin'] فتُمحى معاً عند الخروج. */
export const ADMIN_KEYS = {
  all: ['admin'] as const,
  session: ['session'] as const,
  catalog: ['admin', 'catalog'] as const,
  orders: ['admin', 'orders'] as const,
  overview: ['admin', 'overview'] as const,
  customers: ['admin', 'customers'] as const,
  inventory: ['admin', 'inventory'] as const,
};
