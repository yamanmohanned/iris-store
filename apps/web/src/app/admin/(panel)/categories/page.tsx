import { RequireAccess } from '@/components/admin/RequireAccess';
import CategoriesAdmin from '@/views/admin/store/CategoriesAdmin';

export default function Page() {
  return (
    <RequireAccess section="categories">
      <CategoriesAdmin />
    </RequireAccess>
  );
}
