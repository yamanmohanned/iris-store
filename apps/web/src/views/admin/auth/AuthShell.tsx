import type { ReactNode } from 'react';
import { BrandMark } from '@/components/common/BrandLogo';

/** إطار بسيط لصفحات الدخول الثانوية (استرجاع كلمة المرور، تعيين كلمة مرور جديدة). */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-ivory-canvas p-5 text-on-surface">
      <div className="w-full max-w-[440px] rounded-2xl bg-white p-7 shadow-[0_8px_30px_rgba(42,3,13,0.08),0_2px_8px_rgba(42,3,13,0.04)] sm:p-10">
        <div className="mb-7 text-center">
          <BrandMark label="شعار آيريس" className="mx-auto mb-3.5 h-8 text-imperial-burgundy" />
          <h1 className="mb-2 font-headline-lg text-headline-lg tracking-tight text-warm-ink">{title}</h1>
          {subtitle && <p className="font-body-sm text-body-sm leading-relaxed text-muted-rosewood">{subtitle}</p>}
        </div>
        {children}
      </div>
    </main>
  );
}
