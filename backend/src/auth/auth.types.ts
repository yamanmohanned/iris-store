export const SECTIONS = ['orders', 'products', 'categories', 'settings'] as const;
export type Section = (typeof SECTIONS)[number];
export type Access = 'none' | 'view' | 'edit';
export type Permissions = Record<Section, Access>;

export interface AdminProfile {
  id: string;
  username: string;
  name: string;
  title: string;
  role: 'owner' | 'staff';
  permissions: Permissions;
}

/** The signed-in account for a request, plus the session it came from. */
export interface Actor extends AdminProfile {
  token: string;
}

export interface StaffRecord {
  id: string;
  username: string;
  name: string;
  title: string;
  permissions: Permissions;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
  lastLoginAt?: string;
  ver: number;
  hash: string;
}

/** Staff member as shown on the team screen (no password hash / version). */
export type StaffPublic = Omit<StaffRecord, 'hash' | 'ver'>;
