/**
 * طلبات لوحة الإدارة بأنواع واضحة. الصلاحيات يفرضها الخادم على كل طلب.
 */
import type {
  Branding,
  CatalogData,
  Category,
  CustomerRow,
  Order,
  OrderStatus,
  OwnerOverview,
  Permissions,
  Product,
  ResetMode,
  StaffMember,
  StockSummary,
  StoreSettings,
} from '@iris/shared';
import { api } from './api';

type CatalogReply = { catalog: CatalogData };
const id = encodeURIComponent;

/* ───────────── الكتالوج ───────────── */

/**
 * التعديل جزئي على الخادم: الحقل الذي لا يُرسل يبقى كما هو، فتُرسل الحقول الاختيارية الفارغة صراحة
 * حتى يُمسح ما أزاله المالك (سعر قديم، شارة، مقاسات…).
 */
const cleared = <T extends object>(defaults: Record<string, unknown>, value: T) => ({
  ...defaults,
  ...Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)),
});

export const catalogApi = {
  get: () => api<CatalogReply>('admin/catalog'),
  createCategory: (category: Category) => api<CatalogReply>('admin/categories', { method: 'POST', body: category }),
  updateCategory: (category: Category) =>
    api<CatalogReply>(`admin/categories/${id(category.slug)}`, { method: 'PATCH', body: cleared({ unit: '', hidden: false }, category) }),
  setCategoryHidden: (slug: string, hidden: boolean) =>
    api<CatalogReply>(`admin/categories/${id(slug)}`, { method: 'PATCH', body: { hidden } }),
  reorderCategories: (ids: string[]) => api<CatalogReply>('admin/categories/order', { method: 'PUT', body: { ids } }),
  removeCategory: (slug: string, moveTo?: string) =>
    api<CatalogReply>(`admin/categories/${id(slug)}${moveTo ? `?moveTo=${id(moveTo)}` : ''}`, { method: 'DELETE' }),
  reorderProducts: (ids: string[]) => api<CatalogReply>('admin/products/order', { method: 'PUT', body: { ids } }),
  createProduct: (product: Product) => api<CatalogReply>('admin/products', { method: 'POST', body: product }),
  updateProduct: (product: Product) =>
    api<CatalogReply>(`admin/products/${id(product.id)}`, {
      method: 'PATCH',
      body: cleared(
        { oldPrice: null, badge: null, swatches: [], customColors: [], sizes: [], tags: [], videos: [], hidden: false, content: null },
        product,
      ),
    }),
  setProductHidden: (productId: string, hidden: boolean) =>
    api<CatalogReply>(`admin/products/${id(productId)}`, { method: 'PATCH', body: { hidden } }),
  removeProduct: (productId: string) => api<CatalogReply>(`admin/products/${id(productId)}`, { method: 'DELETE' }),
  import: (categories: Category[], products: Product[]) =>
    api<CatalogReply>('admin/catalog/import', { method: 'POST', body: { categories, products } }),
  saveStore: (settings: Omit<StoreSettings, 'branding'>) => api<CatalogReply>('admin/settings/store', { method: 'PUT', body: settings }),
  saveBranding: (branding: Branding) => api<CatalogReply>('admin/settings/branding', { method: 'PUT', body: branding }),
};

/* ───────────── الطلبات والتقارير ───────────── */

export const ordersApi = {
  list: () => api<{ orders: Order[] }>('admin/orders'),
  setStatus: (orderId: number, status: OrderStatus) =>
    api<{ order: Order }>(`admin/orders/${orderId}/status`, { method: 'PATCH', body: { status } }),
};

export const analyticsApi = {
  overview: (days: number | null) => api<{ overview: OwnerOverview }>(`admin/analytics/overview?days=${days ?? 'all'}`),
  customers: () => api<{ customers: CustomerRow[] }>('admin/customers'),
  inventory: () => api<{ summary: StockSummary; products: Product[] }>('admin/inventory'),
};

/* ───────────── فريق العمل ───────────── */

export interface StaffInput {
  id?: string;
  username: string;
  name: string;
  title: string;
  /** فارغة عند التعديل = تبقى كلمة المرور الحالية */
  password: string;
  permissions: Permissions;
  active: boolean;
}

type StaffReply = { users: StaffMember[]; owner: { username: string } };

export const staffApi = {
  list: () => api<StaffReply>('admin/staff'),
  save: ({ id: staffId, ...user }: StaffInput) =>
    staffId
      ? api<StaffReply>(`admin/staff/${id(staffId)}`, { method: 'PATCH', body: user })
      : api<StaffReply>('admin/staff', { method: 'POST', body: user }),
  remove: (staffId: string) => api<StaffReply>(`admin/staff/${id(staffId)}`, { method: 'DELETE' }),
};

/* ───────────── إنستغرام ───────────── */

export interface InstagramStatus {
  connected: boolean;
  username?: string;
  accountType?: string;
  connectedAt?: string;
  expiresAt?: string;
}

export interface IgItem {
  id: string;
  type: 'IMAGE' | 'VIDEO';
  preview: string;
  available: boolean;
  /** ملف الفيديو (للفيديو فقط) */
  src?: string;
}

export interface IgPost {
  id: string;
  type: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  caption: string;
  permalink: string;
  timestamp: string;
  items: IgItem[];
}

export interface IgFetched {
  media: Array<{ id: string; kind: 'image' | 'video'; url: string; poster?: string }>;
  permalink: string;
  caption: string;
}

export const instagramApi = {
  status: () => api<InstagramStatus>('admin/instagram'),
  connect: (token: string) => api<InstagramStatus>('admin/instagram/connection', { method: 'POST', body: { token } }),
  disconnect: () => api<InstagramStatus>('admin/instagram/connection', { method: 'DELETE' }),
  media: (after?: string | null) =>
    api<{ posts: IgPost[]; next: string | null; username: string }>(`admin/instagram/media${after ? `?after=${id(after)}` : ''}`),
  fetch: (postId: string, childIds: string[]) =>
    api<IgFetched>('admin/instagram/fetch', { method: 'POST', body: { id: postId, childIds } }),
};

/* ───────────── إعادة الضبط ───────────── */

export const systemApi = {
  reset: (input: { password: string; confirm: string; mode: ResetMode }) =>
    api<{ catalog: CatalogData; mode: ResetMode }>('admin/system/reset', { method: 'POST', body: input }),
};
