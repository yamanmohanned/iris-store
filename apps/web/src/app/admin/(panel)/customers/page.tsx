import { RequireAccess } from '@/components/admin/RequireAccess';
import CustomersInsights from '@/views/admin/analytics/CustomersInsights';

export default function Page() {
  return (
    <RequireAccess owner>
      <CustomersInsights />
    </RequireAccess>
  );
}
