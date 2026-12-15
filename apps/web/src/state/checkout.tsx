'use client';

import { GOVERNORATES, isValidIraqiPhone, type PaymentMethod } from '@iris/shared';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useStoredState } from './storage';

export { GOVERNORATES, isValidIraqiPhone };

export interface CheckoutDraft {
  contact: { name: string; phone: string; email: string; whatsapp: boolean };
  delivery: { governorate: string; district: string; neighborhood: string; landmark: string; details: string; notes: string };
  payment: PaymentMethod;
  acceptTerms: boolean;
}

const EMPTY: CheckoutDraft = {
  contact: { name: '', phone: '', email: '', whatsapp: true },
  delivery: { governorate: 'بغداد', district: '', neighborhood: '', landmark: '', details: '', notes: '' },
  payment: 'cod',
  /** يبدأ غير مؤشَّر دائماً: الموافقة قرار صريح في كل طلب */
  acceptTerms: false,
};

interface CheckoutContextValue {
  draft: CheckoutDraft;
  /** true بعد قراءة المسودة المحفوظة في المتصفح */
  ready: boolean;
  setContact: (patch: Partial<CheckoutDraft['contact']>) => void;
  setDelivery: (patch: Partial<CheckoutDraft['delivery']>) => void;
  setPayment: (m: PaymentMethod) => void;
  setAcceptTerms: (v: boolean) => void;
  reset: () => void;
}

const CheckoutContext = createContext<CheckoutContextValue | null>(null);

export function CheckoutProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft, ready] = useStoredState<CheckoutDraft>('iris.checkout.v1', EMPTY, (stored) => ({
    ...EMPTY,
    ...(stored as Partial<CheckoutDraft>),
    // مسودة محفوظة من نسخة قديمة قد تحمل موافقة جاهزة: لا تُستعاد
    acceptTerms: false,
  }));

  const setContact = useCallback(
    (patch: Partial<CheckoutDraft['contact']>) => setDraft((d) => ({ ...d, contact: { ...d.contact, ...patch } })),
    [setDraft],
  );
  const setDelivery = useCallback(
    (patch: Partial<CheckoutDraft['delivery']>) => setDraft((d) => ({ ...d, delivery: { ...d.delivery, ...patch } })),
    [setDraft],
  );
  const setPayment = useCallback((payment: PaymentMethod) => setDraft((d) => ({ ...d, payment })), [setDraft]);
  const setAcceptTerms = useCallback((acceptTerms: boolean) => setDraft((d) => ({ ...d, acceptTerms })), [setDraft]);
  const reset = useCallback(() => setDraft(EMPTY), [setDraft]);

  const value = useMemo(
    () => ({ draft, ready, setContact, setDelivery, setPayment, setAcceptTerms, reset }),
    [draft, ready, setContact, setDelivery, setPayment, setAcceptTerms, reset],
  );
  return <CheckoutContext.Provider value={value}>{children}</CheckoutContext.Provider>;
}

export function useCheckout(): CheckoutContextValue {
  const ctx = useContext(CheckoutContext);
  if (!ctx) throw new Error('useCheckout must be used inside <CheckoutProvider>');
  return ctx;
}
