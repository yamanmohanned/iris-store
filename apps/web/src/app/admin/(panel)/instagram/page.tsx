import { RequireAccess } from '@/components/admin/RequireAccess';
import InstagramImport from '@/views/admin/store/instagram/InstagramImport';

export default function Page() {
  return (
    <RequireAccess section="products" level="edit">
      <InstagramImport />
    </RequireAccess>
  );
}
