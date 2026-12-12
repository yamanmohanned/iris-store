import { RequireAccess } from '@/components/admin/RequireAccess';
import OrdersAdmin from '@/views/admin/store/OrdersAdmin';

export default function Page() {
  return (
    <RequireAccess section="orders">
      <OrdersAdmin />
    </RequireAccess>
  );
}
