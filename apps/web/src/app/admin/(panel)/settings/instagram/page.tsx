import { RequireAccess } from '@/components/admin/RequireAccess';
import InstagramSettings from '@/views/admin/store/settings/InstagramSettings';

export default function Page() {
  return (
    <RequireAccess owner>
      <InstagramSettings />
    </RequireAccess>
  );
}
