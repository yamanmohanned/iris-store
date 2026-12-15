'use client';

import { allows, type Access, type AdminProfile, type Section } from '@iris/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { ADMIN_KEYS } from './adminKeys';

export type { AdminProfile } from '@iris/shared';

/** checking = نتحقق من جلسة سابقة على الخادم عند فتح لوحة الإدارة */
type Stage = 'checking' | 'out' | 'in';

export interface OwnerSetup {
  code: string;
  name: string;
  username: string;
  password: string;
}

interface Session {
  admin: AdminProfile | null;
  /** لا يوجد حساب مالك بعد: تعرض صفحة الدخول إعداد المالك برمز من سجل الخادم */
  setupRequired?: boolean;
}

interface AdminAuthContextValue {
  admin: AdminProfile | null;
  stage: Stage;
  setupRequired: boolean;
  /** هل الحساب الحالي هو المالك؟ (إدارة الفريق وإنستغرام وإعادة الضبط له وحده) */
  isOwner: boolean;
  /** هل يملك الحساب الحالي هذا المستوى من الصلاحية؟ (التعديل يتضمن العرض) */
  can: (section: Section, level?: Exclude<Access, 'none'>) => boolean;
  /** تسجيل الدخول على الخادم (جلسة بملف تعريف ارتباط HttpOnly). يرمي خطأ برسالة عربية عند الفشل. */
  signIn: (identifier: string, password: string) => Promise<void>;
  setupOwner: (input: OwnerSetup) => Promise<void>;
  signOut: () => Promise<void>;
  /** تغيير كلمة مرور الحساب الحالي. */
  changePassword: (current: string, next: string) => Promise<void>;
  /** تغيير هاتف الدخول الخاص بالمدير (يتطلب كلمة المرور الحالية). */
  changePhone: (current: string, phone: string) => Promise<void>;
  /** يعيد قراءة الحساب من الخادم (بعد تغيير صلاحيات أو إعادة ضبط). */
  refresh: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

/**
 * جلسة لوحة الإدارة (المالك أو موظف). التحقق والصلاحيات تُفرض على الخادم؛ هنا فقط لإخفاء
 * ما لا يخص الحساب. هذا المزوّد داخل مسارات /admin فقط، فلا يرسل الزائر طلبات للوحة.
 */
export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const session = useQuery({ queryKey: ADMIN_KEYS.session, queryFn: () => api<Session>('auth/me'), staleTime: 60_000, retry: 1 });

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.session });
  }, [queryClient]);

  const begin = useCallback(
    (admin: AdminProfile) => {
      queryClient.removeQueries({ queryKey: ADMIN_KEYS.all });
      queryClient.setQueryData<Session>(ADMIN_KEYS.session, { admin, setupRequired: false });
    },
    [queryClient],
  );

  const signIn = useCallback(
    async (identifier: string, password: string) => {
      begin((await api<{ admin: AdminProfile }>('auth/login', { method: 'POST', body: { identifier, password } })).admin);
    },
    [begin],
  );

  const setupOwner = useCallback(
    async (input: OwnerSetup) => {
      begin((await api<{ admin: AdminProfile }>('setup', { method: 'POST', body: input })).admin);
    },
    [begin],
  );

  const signOut = useCallback(async () => {
    try {
      await api('auth/logout', { method: 'POST' });
    } finally {
      queryClient.setQueryData<Session>(ADMIN_KEYS.session, { admin: null, setupRequired: false });
      queryClient.removeQueries({ queryKey: ADMIN_KEYS.all });
    }
  }, [queryClient]);

  const changePassword = useCallback(
    async (current: string, next: string) => {
      await api('auth/password', { method: 'POST', body: { current, next } });
      // يرفع قيد التغيير الإجباري من الجلسة المحفوظة
      await queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.session });
    },
    [queryClient],
  );

  const changePhone = useCallback(
    async (current: string, phone: string) => {
      await api('auth/phone', { method: 'POST', body: { current, phone } });
      await queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.session });
    },
    [queryClient],
  );

  const admin = session.data?.admin ?? null;
  const stage: Stage = session.isPending ? 'checking' : admin ? 'in' : 'out';
  const setupRequired = !!session.data?.setupRequired;

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      admin,
      stage,
      setupRequired,
      isOwner: admin?.role === 'owner',
      can: (section, level = 'view') => allows(admin?.permissions, section, level),
      signIn,
      setupOwner,
      signOut,
      changePassword,
      changePhone,
      refresh,
    }),
    [admin, stage, setupRequired, signIn, setupOwner, signOut, changePassword, changePhone, refresh],
  );
  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside <AdminAuthProvider>');
  return ctx;
}
