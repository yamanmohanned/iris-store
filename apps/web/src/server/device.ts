import 'server-only';

import { headers } from 'next/headers';

const MOBILE_UA = /Android.+Mobile|iPhone|iPod|Windows Phone|webOS|BlackBerry|Opera Mini|IEMobile/i;

/** هل يطلب الصفحة هاتف؟ (تلميح العميل أولاً، ثم User-Agent). الأجهزة اللوحية تأخذ تصميم الديسكتوب كما في السابق. */
export async function isMobileRequest(): Promise<boolean> {
  const h = await headers();
  const hint = h.get('sec-ch-ua-mobile');
  if (hint === '?1') return true;
  if (hint === '?0') return false;
  return MOBILE_UA.test(h.get('user-agent') ?? '');
}
