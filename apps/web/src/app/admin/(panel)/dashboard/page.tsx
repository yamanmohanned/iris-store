import { RequireAccess } from '@/components/admin/RequireAccess';
import OwnerAnalytics from '@/views/admin/analytics/OwnerAnalytics';

export default function Page() {
  return (
    <RequireAccess owner>
      <OwnerAnalytics />
    </RequireAccess>
  );
}
