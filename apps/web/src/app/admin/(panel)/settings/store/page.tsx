import { RequireAccess } from '@/components/admin/RequireAccess';
import StoreSettingsTab from '@/views/admin/store/settings/StoreSettingsTab';

export default function Page() {
  return (
    <RequireAccess section="settings">
      <StoreSettingsTab />
    </RequireAccess>
  );
}
