import { RequireAccess } from '@/components/admin/RequireAccess';
import StaffAdmin from '@/views/admin/store/StaffAdmin';

export default function Page() {
  return (
    <RequireAccess owner>
      <StaffAdmin />
    </RequireAccess>
  );
}
