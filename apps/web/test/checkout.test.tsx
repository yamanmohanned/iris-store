import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CartProvider, useCart } from '@/state/cart';
import { CheckoutProvider } from '@/state/checkout';
import { OrdersProvider } from '@/state/orders';
import { ToastProvider } from '@/state/toast';
import CheckoutPage from '@/views/checkout/CheckoutPage';
import { catalogData, wrapper } from './fixtures';

function AddLine() {
  const cart = useCart();
  return (
    <button type="button" onClick={() => cart.add('p1', 2, { metal: 'ذهبي', size: '45 سم' })}>
      add
    </button>
  );
}

async function setup(settings = {}) {
  const Outer = wrapper(catalogData(settings));
  render(
    <Outer>
      <ToastProvider>
        <CartProvider>
          <OrdersProvider>
            <CheckoutProvider>
              <AddLine />
              <CheckoutPage />
            </CheckoutProvider>
          </OrdersProvider>
        </CartProvider>
      </ToastProvider>
    </Outer>,
  );
  await act(async () => {});
  fireEvent.click(screen.getByText('add'));
  await act(async () => {});
}

beforeEach(() => {
  // jsdom has no matchMedia: a desktop-width, motion-allowed browser
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  window.matchMedia = globalThis.matchMedia;
  Element.prototype.scrollIntoView = vi.fn();
});

describe('checkout (one page)', () => {
  it('terms start unticked, even when an old saved draft had them ticked', async () => {
    window.localStorage.setItem(
      'iris.checkout.v1',
      JSON.stringify({ acceptTerms: true, contact: { name: 'x', phone: '', email: '', whatsapp: true } }),
    );
    await setup();
    expect((screen.getByLabelText(/أوافق على/) as HTMLInputElement).checked).toBe(false);
  });

  it('submit with an empty form shows every error and moves focus to the first invalid field', async () => {
    await setup();
    const submit = screen.getAllByRole('button', { name: /تأكيد الطلب/ })[0];
    await act(async () => {
      fireEvent.click(submit);
    });
    expect(document.activeElement?.id).toBe('full-name');
    expect(screen.getByText('يرجى إدخال الاسم الكامل للمستلمة.')).toBeTruthy();
    expect(screen.getByText(/رقم هاتف عراقي صحيح/)).toBeTruthy();
    expect(screen.getByText(/يرجى الموافقة على سياسة الشحن/)).toBeTruthy();
  });

  it('a phone error appears on blur and disappears as soon as the number is valid', async () => {
    await setup();
    const phone = screen.getByLabelText(/رقم الهاتف/);
    fireEvent.change(phone, { target: { value: '123' } });
    fireEvent.blur(phone);
    expect(screen.getByText(/رقم هاتف عراقي صحيح/)).toBeTruthy();
    fireEvent.change(phone, { target: { value: '0770 123 4567' } });
    expect(screen.queryByText(/رقم هاتف عراقي صحيح/)).toBeNull();
  });

  it('the summary shows name, phone, currency and the chosen colour and size', async () => {
    await setup();
    fireEvent.change(screen.getByLabelText(/الاسم الكامل/), { target: { value: 'سارة أحمد' } });
    fireEvent.change(screen.getByLabelText(/رقم الهاتف/), { target: { value: '07701234567' } });
    const summary = screen.getByText('تعديل السلة').closest('.rounded-\\[20px\\]') as HTMLElement;
    const text = within(summary).getByText(/اللون: ذهبي/).textContent ?? '';
    expect(text).toContain('المقاس: 45 سم');
    expect(summary.textContent).toContain('سارة أحمد');
    expect(summary.textContent).toContain('07701234567');
    expect(summary.textContent).toMatch(/20,?000\s*د\.ع/);
  });

  it('delivery fee follows the governorate and is not styled green', async () => {
    await setup({ governorateFees: { البصرة: 9000 } });
    fireEvent.change(screen.getByLabelText('المحافظة'), { target: { value: 'البصرة' } });
    const line = screen.getByText(/أجور التوصيل إلى البصرة/);
    expect(line.textContent).toMatch(/9,?000/);
    expect(line.className).not.toMatch(/success|green/);
  });
});
