import type { User } from '@iris/database';
import { FULL_ACCESS, type AdminProfile, type Permissions, type StaffMember } from '@iris/shared';

export const permissionsOf = (u: User): Permissions => ({
  orders: u.ordersAccess,
  products: u.productsAccess,
  categories: u.categoriesAccess,
  settings: u.settingsAccess,
});

export const permissionColumns = (p: Permissions) => ({
  ordersAccess: p.orders,
  productsAccess: p.products,
  categoriesAccess: p.categories,
  settingsAccess: p.settings,
});

export function profileOf(u: User): AdminProfile {
  const owner = u.role === 'owner';
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    title: u.title || (owner ? 'المالك' : 'موظف'),
    role: u.role,
    permissions: owner ? FULL_ACCESS : permissionsOf(u),
    ...(u.email ? { email: u.email } : {}),
    ...(u.phone ? { phone: u.phone } : {}),
    mustChangePassword: u.mustChangePassword,
  };
}

export function staffMemberOf(u: User): StaffMember {
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    title: u.title,
    permissions: permissionsOf(u),
    active: u.active,
    createdAt: u.createdAt.toISOString(),
    ...(u.updatedAt ? { updatedAt: u.updatedAt.toISOString() } : {}),
    ...(u.lastLoginAt ? { lastLoginAt: u.lastLoginAt.toISOString() } : {}),
  };
}
