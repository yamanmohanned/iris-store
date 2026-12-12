import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CartProvider, MAX_QTY, lineKey, useCart } from '@/state/cart';
import { catalogData, wrapper } from './fixtures';

function setup(data = catalogData()) {
  const Outer = wrapper(data);
  return renderHook(() => useCart(), {
    wrapper: ({ children }) => (
      <Outer>
        <CartProvider>{children}</CartProvider>
      </Outer>
    ),
  });
}
const ready = () => act(async () => {});
afterEach(() => vi.unstubAllGlobals());

describe('cart', () => {
  it('adds, merges identical lines, caps by stock and removes', async () => {
    const { result } = setup();
    await ready();
    act(() => result.current.add('p1', 2));
    act(() => result.current.add('p1', 1));
    expect(result.current.items).toHaveLength(1);
    expect(result.current.count).toBe(3);
    act(() => result.current.add('p2', 4)); // stock is 1
    expect(result.current.items.find((i) => i.product.id === 'p2')!.qty).toBe(1);
    act(() => result.current.add('p1', 50));
    expect(result.current.items.find((i) => i.product.id === 'p1')!.qty).toBe(Math.min(MAX_QTY, 5));
    act(() => result.current.remove(lineKey({ productId: 'p2' })));
    expect(result.current.items.map((i) => i.product.id)).toEqual(['p1']);
  });

  it('refuses sold-out and unknown products', async () => {
    const { result } = setup();
    await ready();
    act(() => {
      result.current.add('gone');
      result.current.add('nope');
    });
    expect(result.current.items).toHaveLength(0);
  });

  it('keeps variants (metal/size) as separate lines', async () => {
    const { result } = setup();
    await ready();
    act(() => {
      result.current.add('p1', 1, { metal: 'ذهبي' });
      result.current.add('p1', 1, { metal: 'فضي' });
    });
    expect(result.current.items).toHaveLength(2);
  });

  it('charges shipping below the threshold and waives it above', async () => {
    const { result } = setup();
    await ready();
    act(() => result.current.add('p1', 1));
    expect(result.current).toMatchObject({ subtotal: 10_000, shipping: 5000, total: 15_000, freeShippingRemaining: 40_000, savings: 2000 });
    act(() => result.current.add('p1', 4));
    expect(result.current).toMatchObject({
      subtotal: 50_000,
      shipping: 0,
      total: 50_000,
      freeShippingRemaining: 0,
      freeShippingProgress: 100,
    });
  });

  it('empty cart has no shipping; setQty(0) removes the line; setQty respects the stock cap', async () => {
    const { result } = setup();
    await ready();
    expect(result.current).toMatchObject({ shipping: 0, total: 0, count: 0 });
    act(() => result.current.add('p1', 1));
    act(() => result.current.setQty(lineKey({ productId: 'p1' }), 99));
    expect(result.current.items[0]!.qty).toBe(Math.min(MAX_QTY, 5));
    act(() => result.current.setQty(lineKey({ productId: 'p1' }), 0));
    expect(result.current.items).toHaveLength(0);
  });

  it('a product that sold out or was hidden after being added is excluded from the totals', async () => {
    window.localStorage.setItem(
      'iris.cart.v1',
      JSON.stringify([
        { productId: 'gone', qty: 1 },
        { productId: 'secret', qty: 1 },
        { productId: 'p1', qty: 1 },
      ]),
    );
    const { result } = setup();
    await ready();
    expect(result.current.items.map((i) => [i.product.id, i.available])).toEqual([
      ['gone', false],
      ['secret', false],
      ['p1', true],
    ]);
    expect(result.current.subtotal).toBe(10_000);
    expect(result.current.count).toBe(1);
  });

  it('the cart survives a reload (localStorage)', async () => {
    const first = setup();
    await ready();
    act(() => first.result.current.add('p1', 2));
    first.unmount();
    const second = setup();
    await ready();
    expect(second.result.current.count).toBe(2);
  });

  it('applies a coupon only when the server accepts it, and discounts the subtotal', async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const { code } = JSON.parse(String(init.body)) as { code: string };
      const coupon = code === 'IRIS10' ? { code: 'IRIS10', percent: 10, label: 'خصم' } : null;
      return new Response(JSON.stringify({ ok: true, coupon }), { headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = setup();
    await ready();
    act(() => result.current.add('p2', 1)); // 25,000
    let accepted = true;
    await act(async () => {
      accepted = await result.current.applyCoupon('wrong');
    });
    expect(accepted).toBe(false);
    expect(result.current.discount).toBe(0);
    await act(async () => {
      accepted = await result.current.applyCoupon(' iris10 ');
    });
    expect(accepted).toBe(true);
    expect(result.current).toMatchObject({ discount: 2500, total: 22_500 + 5000 });
    expect(fetchMock.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)).code)).toEqual(['WRONG', 'IRIS10']);
    act(() => result.current.removeCoupon());
    expect(result.current.discount).toBe(0);
  });
});
