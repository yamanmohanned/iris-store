'use client';

/**
 * طلبات المتجر للوحة الإدارة. استعلام مشترك فيتزامن عدّاد الشريط الجانبي مع صفحة الطلبات،
 * ويُحدَّث كل دقيقة لالتقاط الطلبات الجديدة.
 */
import type { Order, OrderStatus } from '@iris/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { ordersApi } from '@/lib/adminApi';
import { ADMIN_KEYS } from './adminKeys';

const NONE: Order[] = [];

/** enabled=false لمن لا يملك صلاحية عرض الطلبات: لا تحميل ولا تحديث دوري. */
export function useAdminOrders(enabled = true) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ADMIN_KEYS.orders,
    queryFn: async () => (await ordersApi.list()).orders,
    enabled,
    refetchInterval: 60_000,
  });
  const orders = query.data ?? NONE;

  const setStatus = useCallback(
    async (id: number, status: OrderStatus) => {
      const { order } = await ordersApi.setStatus(id, status);
      queryClient.setQueryData<Order[]>(ADMIN_KEYS.orders, (list) => list?.map((o) => (o.id === id ? order : o)));
      // الإلغاء والإرجاع يغيّران المخزون والتقارير
      for (const queryKey of [ADMIN_KEYS.catalog, ADMIN_KEYS.overview, ADMIN_KEYS.customers, ADMIN_KEYS.inventory]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      return order;
    },
    [queryClient],
  );

  return {
    orders,
    loading: query.isFetching,
    error: query.error ? query.error.message : null,
    loadedAt: query.dataUpdatedAt,
    refresh: async () => {
      await query.refetch();
    },
    setStatus,
    pending: orders.filter((o) => o.status === 'pending').length,
  };
}
