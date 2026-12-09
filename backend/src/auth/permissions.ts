import { SECTIONS, type Access, type Permissions, type Section } from './auth.types.js';

export const FULL_ACCESS: Permissions = { orders: 'edit', products: 'edit', categories: 'edit', settings: 'edit' };
export const MAX_STAFF = 50;
export const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

/** Does `perms` allow `level` on `section`? ("edit" implies "view".) */
export function allows(perms: Permissions | null | undefined, section: Section, level: 'view' | 'edit' = 'view'): boolean {
  const have: Access = perms?.[section] ?? 'none';
  return level === 'view' ? have !== 'none' : have === 'edit';
}

/** Any input → valid permissions; unknown values become "none". */
export function cleanPermissions(input: unknown): Permissions {
  const src = (input !== null && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out = { orders: 'none', products: 'none', categories: 'none', settings: 'none' } as Permissions;
  for (const s of SECTIONS) {
    const v = src[s];
    out[s] = v === 'view' || v === 'edit' ? v : 'none';
  }
  return out;
}

/** Catalog save / upload need edit on at least one catalog section. */
export const CATALOG_SECTIONS: Section[] = ['products', 'categories', 'settings'];
export const canEditCatalog = (perms: Permissions) => CATALOG_SECTIONS.some((s) => allows(perms, s, 'edit'));
