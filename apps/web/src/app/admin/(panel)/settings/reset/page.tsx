import { RequireAccess } from '@/components/admin/RequireAccess';
import ResetSettings from '@/views/admin/store/settings/ResetSettings';

export default function Page() {
  return (
    <RequireAccess owner>
      <ResetSettings />
    </RequireAccess>
  );
}
