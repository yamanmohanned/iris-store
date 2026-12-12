import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '@/lib/api';

const reply = (body: unknown, init: ResponseInit = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { headers: { 'Content-Type': 'application/json' }, ...init });

afterEach(() => vi.unstubAllGlobals());

describe('API client', () => {
  it('sends the CSRF header, same-origin cookies and a JSON body to /api/v1', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply({ ok: true, order: { id: 1 } }));
    vi.stubGlobal('fetch', fetchMock);
    const out = await api<{ order: { id: number } }>('orders', { method: 'POST', body: { a: 1 }, headers: { 'Idempotency-Key': 'k1' } });
    expect(out.order.id).toBe(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('/api/v1/orders');
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin', cache: 'no-store', body: '{"a":1}' });
    expect(init.headers).toMatchObject({
      'X-Requested-With': 'iris',
      'Content-Type': 'application/json',
      'Idempotency-Key': 'k1',
      Accept: 'application/json',
    });
  });

  it('uploads multipart forms without forcing a content type', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply({ ok: true, url: '/uploads/x.png' }));
    vi.stubGlobal('fetch', fetchMock);
    const form = new FormData();
    form.append('file', new Blob(['x']), 'x.png');
    await api('admin/uploads', { method: 'POST', form });
    const init = fetchMock.mock.calls[0]![1] as RequestInit & { headers: Record<string, string> };
    expect(init.body).toBe(form);
    expect(init.headers['Content-Type']).toBeUndefined();
  });

  it('turns the server error body into an ApiError with the status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({ ok: false, error: 'الكمية غير متوفرة.' }, { status: 409 })));
    await expect(api('orders', { method: 'POST', body: {} })).rejects.toMatchObject({ message: 'الكمية غير متوفرة.', status: 409 });
  });

  it('treats ok:false inside a 200 as a failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({ ok: false, error: 'مرفوض' })));
    await expect(api('x')).rejects.toBeInstanceOf(ApiError);
  });

  it('gives a friendly message when the server is unreachable or returns HTML', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(api('x')).rejects.toMatchObject({ status: 0 });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>502</html>', { status: 502, headers: { 'Content-Type': 'text/html' } })),
    );
    await expect(api('x')).rejects.toMatchObject({ status: 502, message: expect.stringContaining('الخادم غير متاح') });
  });
});
