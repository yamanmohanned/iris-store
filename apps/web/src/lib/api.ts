/** عميل واجهة NestJS من المتصفح: نفس المصدر (/api/v1)، كوكي الجلسة، وترويسة الحماية من CSRF. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export async function api<T>(
  path: string,
  init: { method?: Method; body?: unknown; form?: FormData; headers?: Record<string, string> } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Requested-With': 'iris', ...init.headers };
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(init.body);
  }

  let res: Response;
  try {
    res = await fetch(`/api/v1/${path}`, { method: init.method ?? 'GET', headers, body, credentials: 'same-origin', cache: 'no-store' });
  } catch {
    throw new ApiError('تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مجدداً.', 0);
  }
  const data = (res.headers.get('content-type') ?? '').includes('application/json')
    ? ((await res.json().catch(() => null)) as ({ ok?: boolean; error?: string } & T) | null)
    : null;
  if (!res.ok || !data || data.ok === false) {
    throw new ApiError(data?.error || 'الخادم غير متاح حالياً. حاول بعد قليل.', res.ok ? 503 : res.status);
  }
  return data;
}
