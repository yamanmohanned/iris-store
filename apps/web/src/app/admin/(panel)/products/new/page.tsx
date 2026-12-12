import { RequireAccess } from '@/components/admin/RequireAccess';
import ProductEditor from '@/views/admin/store/ProductEditor';

export default function Page() {
  return (
    <RequireAccess section="products" level="edit">
      <ProductEditor />
    </RequireAccess>
  );
}
