'use client';

import { Responsive } from '@/components/common/Responsive';
import { useCart } from '@/state/cart';
import CartEmptyMobile from '@/views/mobile/cart/CartEmptyMobile';
import CartMobile from '@/views/mobile/cart/CartMobile';
import CartPage from './CartPage';

/** السلة: على الهاتف تصميم «ممتلئة» أو «فارغة» بحسب المحتوى. */
export default function CartRoute() {
  const { items } = useCart();
  return <Responsive desktop={<CartPage />} mobile={items.length > 0 ? <CartMobile /> : <CartEmptyMobile />} />;
}
