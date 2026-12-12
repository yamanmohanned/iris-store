import type { ReactNode } from 'react';
import SettingsLayout from '@/views/admin/store/settings/SettingsLayout';

export default function Layout({ children }: { children: ReactNode }) {
  return <SettingsLayout>{children}</SettingsLayout>;
}
