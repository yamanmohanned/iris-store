'use client';

import type { NewOrderInput, Order, TrackedOrder } from '@iris/shared';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { readJSON, useStoredState, writeJSON } from './storage';

export {
  customerStatusLabels,
  orderStatusLabels,
  paymentLabels,
  type NewOrderInput,
  type Order,
  type OrderLine,
  type OrderStatus,
  type PaymentMethod,
  type TrackedOrder,
} from '@iris/shared';

const ATTEMPT_KEY = 'iris.checkout.attempt.v1';

interface OrdersContextValue {
  /** طلبات هذا الزبون (المرسلة من هذا الجهاز) */
  orders: Order[];
  /** true بعد قراءة الطلبات المحفوظة في المتصفح */
  ready: boolean;
  getOrder: (id: number | string | undefined) => Order | undefined;
  /** يرسل الطلب إلى المتجر. يرمي خطأ برسالة عربية عند الفشل. */
  placeOrder: (input: NewOrderInput) => Promise<Order>;
  /** يجلب الحالة الحالية لطلب من الخادم (للتتبع) ويحدّث النسخة المحلية. */
  trackOrder: (id: number | string, phone: string) => Promise<TrackedOrder>;
}

const OrdersContext = createContext<OrdersContextValue | null>(null);

/**
 * مفتاح محاولة الشراء: إعادة إرسال الطلب نفسه (انقطاع شبكة، ضغطتان) بالمفتاح نفسه، فلا ينشئ الخادم طلبين.
 */
function attemptKey(input: NewOrderInput): string {
  const signature = JSON.stringify(input);
  const saved = readJSON<{ signature: string; key: string } | null>(ATTEMPT_KEY, null);
  if (saved?.signature === signature) return saved.key;
  const key = crypto.randomUUID();
  writeJSON(ATTEMPT_KEY, { signature, key });
  return key;
}

export function OrdersProvider({ children }: { children: ReactNode }) {
  const [orders, setOrders, ready] = useStoredState<Order[]>('iris.orders.v1', []);

  const getOrder = useCallback((id: number | string | undefined) => orders.find((o) => String(o.id) === String(id)), [orders]);

  const placeOrder = useCallback(
    async (input: NewOrderInput) => {
      const res = await api<{ order: Order }>('orders', { method: 'POST', body: input, headers: { 'Idempotency-Key': attemptKey(input) } });
      writeJSON(ATTEMPT_KEY, null);
      setOrders((prev) => [res.order, ...prev.filter((o) => o.id !== res.order.id)]);
      return res.order;
    },
    [setOrders],
  );

  const trackOrder = useCallback(
    async (id: number | string, phone: string) => {
      // POST: رقم الهاتف لا يظهر في الرابط ولا في سجلات الخادم
      const res = await api<{ order: TrackedOrder }>('orders/track', {
        method: 'POST',
        body: { id: String(id).replace(/\D/g, ''), phone },
      });
      // النسخة المحلية تحتفظ بالاسم والعنوان من وقت الطلب، وتأخذ الحالة والمبالغ من الخادم
      setOrders((prev) => prev.map((o) => (o.id === res.order.id ? { ...o, ...res.order } : o)));
      return res.order;
    },
    [setOrders],
  );

  const value = useMemo(() => ({ orders, ready, getOrder, placeOrder, trackOrder }), [orders, ready, getOrder, placeOrder, trackOrder]);
  return <OrdersContext.Provider value={value}>{children}</OrdersContext.Provider>;
}

export function useOrders(): OrdersContextValue {
  const ctx = useContext(OrdersContext);
  if (!ctx) throw new Error('useOrders must be used inside <OrdersProvider>');
  return ctx;
}
