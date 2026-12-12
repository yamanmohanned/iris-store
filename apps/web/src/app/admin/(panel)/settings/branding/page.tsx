import { RequireAccess } from '@/components/admin/RequireAccess';
import BrandingSettings from '@/views/admin/store/settings/BrandingSettings';

export default function Page() {
  return (
    <RequireAccess section="settings">
      <BrandingSettings />
    </RequireAccess>
  );
}
