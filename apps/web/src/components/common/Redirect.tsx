'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** تحويل من المتصفح حين يعتمد على حالة لا يعرفها الخادم (السلة المحلية، صلاحيات الجلسة). */
export function Redirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => router.replace(to), [router, to]);
  return null;
}
