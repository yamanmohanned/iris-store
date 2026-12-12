import { RequireAccess } from '@/components/admin/RequireAccess';
import ProductsAdmin from '@/views/admin/store/ProductsAdmin';

export default function Page() {
  return (
    <RequireAccess section="products">
      <ProductsAdmin />
    </RequireAccess>
  );
}
