'use client';

import type { ReactNode } from 'react';
import { BrandMark } from '@/components/common/BrandLogo';
import { Icon } from '@/components/common/Icon';

export const authInput =
  'h-12 w-full rounded-xl bg-ivory-canvas/60 px-4 text-left font-body-md text-body-md text-warm-ink shadow-inner outline-hidden transition-all duration-200 placeholder:text-muted-rosewood/50 focus:bg-white focus:shadow-md';

export const authButton =
  'relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-imperial-burgundy font-label-lg text-label-lg font-semibold text-surface-bright shadow-[0_4px_16px_rgba(78,24,37,0.28)] transition-all duration-200 hover:bg-burgundy-600 active:translate-y-px disabled:opacity-60';

/** إطار صفحات الدخول المساندة (استعادة كلمة المرور، تغيير كلمة المرور المؤقتة): بطاقة وسط الصفحة بهوية اللوحة. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="bg-ivory-canvas text-on-surface selection:bg-rose-mist selection:text-wine-night">
      <main className="relative flex min-h-screen w-full items-center justify-center p-5 sm:p-12">
        <div className="pointer-events-none absolute inset-0 bg-linear-to-b from-rose-mist/15 via-transparent to-parchment/30" />
        <div className="relative z-10 w-full max-w-[440px] rounded-2xl bg-white p-7 shadow-[0_8px_30px_rgba(42,3,13,0.08),0_2px_8px_rgba(42,3,13,0.04)] sm:p-10">
          <div className="mb-7 text-center">
            <BrandMark label="شعار آيريس" className="mx-auto mb-3.5 h-8 text-imperial-burgundy" />
            <h1 className="mb-2 font-headline-lg text-headline-lg tracking-tight text-warm-ink">{title}</h1>
            <p className="font-body-sm text-body-sm leading-relaxed text-muted-rosewood">{subtitle}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

export function AuthError({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl bg-semantic-error-bg p-4 text-semantic-error shadow-sm">
      <Icon name="error" fill className="mt-0.5 shrink-0 text-[20px]" />
      <p className="flex-1 font-body-sm text-body-sm leading-snug">{children}</p>
    </div>
  );
}

export function AuthLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label className="mb-2 block font-label-lg text-label-lg font-medium text-warm-ink" htmlFor={htmlFor}>
      {children}
    </label>
  );
}
