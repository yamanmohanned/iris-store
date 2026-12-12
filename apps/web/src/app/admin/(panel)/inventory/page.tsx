import { RequireAccess } from '@/components/admin/RequireAccess';
import InventoryInsights from '@/views/admin/analytics/InventoryInsights';

export default function Page() {
  return (
    <RequireAccess owner>
      <InventoryInsights />
    </RequireAccess>
  );
}
