'use client';

import { passwordProblem } from '@iris/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Redirect } from '@/components/common/Redirect';
import { BrandMark } from '@/components/common/BrandLogo';
import { Icon } from '@/components/common/Icon';
import { useAdminAuth } from '@/state/adminAuth';

/** وجهة ما بعد الدخول: داخل اللوحة فقط (لا يُقبل رابط خارجي من شريط العنوان). */
const safeTarget = (from: string | null) =>
  from && /^\/admin(\/[\w\-/%]*)?$/.test(from) && !from.startsWith('/admin/login') ? from : '/admin';

/**
 * دخول لوحة الإدارة. التحقق على الخادم؛ وحين لا يوجد حساب مالك بعد (أول تشغيل) تعرض الصفحة
 * إنشاءه برمز الإعداد المطبوع في سجل الخادم، فلا توجد كلمة مرور افتراضية أبداً.
 */
export default function AdminLogin() {
  const { admin, signIn, setupOwner, setupRequired } = useAdminAuth();
  const router = useRouter();
  const from = safeTarget(useSearchParams().get('from'));
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (admin) return <Redirect to={from} />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (setupRequired) {
      const problem = passwordProblem(password, username.trim().toLowerCase());
      if (problem) return setError(problem);
    }
    setBusy(true);
    try {
      if (setupRequired)
        await setupOwner({
          code,
          name: name.trim(),
          username: username.trim(),
          password,
          ...(phone.trim() ? { phone: phone.trim() } : {}),
        });
      else await signIn(username.trim(), password);
      router.replace(from);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
      setBusy(false);
    }
  };

  return (
    <div className="bg-ivory-canvas text-on-surface selection:bg-rose-mist selection:text-wine-night">
      <main className="flex min-h-screen w-full flex-col lg:flex-row">
        <div className="relative hidden w-full select-none flex-col justify-between overflow-hidden bg-wine-night p-8 text-surface-bright sm:p-14 lg:flex lg:w-1/2 lg:p-20">
          <div className="pointer-events-none absolute -right-24 top-1/4 h-96 w-96 rounded-full bg-primary-container/20 blur-[120px]" />
          <div className="pointer-events-none absolute bottom-10 left-0 h-80 w-80 rounded-full bg-royal-gold/10 blur-[100px]" />
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.04]"
            height="100%"
            width="100%"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern height="60" id="islamic-lattice" patternUnits="userSpaceOnUse" width="60">
                <path d="M30 0 L60 30 L30 60 L0 30 Z" fill="none" stroke="#C9A24B" strokeWidth="1.2" />
                <path d="M30 15 L45 30 L30 45 L15 30 Z" fill="none" stroke="#C9A24B" strokeWidth="0.8" />
                <circle cx="30" cy="30" fill="none" r="3.5" stroke="#C9A24B" strokeWidth="0.7" />
              </pattern>
            </defs>
            <rect fill="url(#islamic-lattice)" height="100%" width="100%" />
          </svg>
          <div className="relative z-10 flex items-center gap-3">
            <div className="h-2.5 w-2.5 rotate-45 bg-champagne-gold" />
            <span className="font-label-md text-label-md uppercase tracking-widest text-champagne-gold">IRIS STORE · ACCESSORIES</span>
          </div>
          <div className="relative z-10 my-auto flex max-w-lg flex-col items-start py-12">
            <div className="relative mb-10 flex h-28 w-28 items-center justify-center rounded-full bg-deep-oxblood/60 p-3 shadow-2xl backdrop-blur-sm">
              <div className="absolute inset-0 rounded-full bg-linear-to-tr from-royal-gold/30 via-transparent to-champagne-gold/20" />
              <BrandMark
                label="شعار آيريس"
                onDark
                className="relative h-8 text-champagne-gold drop-shadow-[0_2px_12px_rgba(201,162,75,0.4)]"
              />
            </div>
            <span className="mb-2 block font-headline-sm text-headline-sm tracking-wider text-royal-gold">آيريس ستور</span>
            <h1 className="mb-4 font-display-lg text-display-lg leading-tight tracking-tight text-surface-bright">لوحة إدارة المتجر</h1>
            <div className="my-6 flex w-full items-center gap-3">
              <div className="flex flex-1 flex-col gap-[3px]">
                <div className="h-px w-full bg-royal-gold/45" />
                <div className="h-px w-full bg-royal-gold/20" />
              </div>
              <span className="select-none font-label-sm text-label-sm text-champagne-gold">◆</span>
              <div className="flex flex-1 flex-col gap-[3px]">
                <div className="h-px w-full bg-royal-gold/45" />
                <div className="h-px w-full bg-royal-gold/20" />
              </div>
            </div>
            <p className="font-body-lg text-body-lg font-light leading-relaxed text-rose-mist/90">
              أضف الأقسام والمنتجات، تابع الطلبات الواردة من المتجر، وعدّل أسعار التوصيل والقسائم من مكان واحد.
            </p>
          </div>
          <div className="relative z-10 flex items-center gap-2.5 pt-6 text-champagne-gold/80">
            <Icon name="verified_user" className="text-[18px]" />
            <span className="font-label-sm text-label-sm tracking-wide">جلسة محمية على الخادم · المحاولات الخاطئة المتكررة تُقيَّد مؤقتاً</span>
          </div>
        </div>

        <div className="relative flex min-h-screen w-full items-center justify-center p-5 sm:p-12 lg:w-1/2 lg:p-16">
          <div className="pointer-events-none absolute inset-0 bg-linear-to-b from-rose-mist/15 via-transparent to-parchment/30" />
          <div className="relative z-10 w-full max-w-[440px] rounded-2xl bg-white p-7 shadow-[0_8px_30px_rgba(42,3,13,0.08),0_2px_8px_rgba(42,3,13,0.04)] sm:p-10">
            <div className="mb-7 text-center">
              <BrandMark label="شعار آيريس" className="mx-auto mb-3.5 h-8 text-imperial-burgundy" />
              <h2 className="mb-2 font-headline-lg text-headline-lg tracking-tight text-warm-ink">
                {setupRequired ? 'إنشاء حساب المالك' : 'تسجيل الدخول'}
              </h2>
              <p className="font-body-sm text-body-sm leading-relaxed text-muted-rosewood">
                {setupRequired
                  ? 'أول تشغيل للمتجر: أدخل رمز الإعداد المطبوع في سجل الخادم ثم اختر بيانات دخولك'
                  : 'أدخل رقم هاتفك (أو اسم المستخدم) وكلمة المرور'}
              </p>
            </div>

            {error && (
              <div role="alert" className="mb-6 flex items-start gap-3 rounded-xl bg-semantic-error-bg p-4 text-semantic-error shadow-sm">
                <Icon name="error" fill className="mt-0.5 shrink-0 text-[20px]" />
                <p className="flex-1 font-body-sm text-body-sm leading-snug">{error}</p>
              </div>
            )}

            <form className="space-y-5" onSubmit={(e) => void submit(e)}>
              {setupRequired && (
                <>
                  <SetupField id="setup-code" label="رمز الإعداد" icon="vpn_key" value={code} onChange={setCode} ltr autoComplete="off" />
                  <SetupField id="owner-name" label="اسمك" icon="person" value={name} onChange={setName} autoComplete="name" />
                  <SetupField
                    id="owner-phone"
                    label="هاتفك الخاص (لاستعادة كلمة المرور)"
                    icon="smartphone"
                    value={phone}
                    onChange={setPhone}
                    ltr
                    autoComplete="tel"
                    optional
                  />
                </>
              )}
              <div className="space-y-2">
                <label className="block font-label-lg text-label-lg font-medium text-warm-ink" htmlFor="username">
                  {setupRequired ? 'اسم المستخدم' : 'رقم الهاتف أو اسم المستخدم'}
                </label>
                <div className="relative flex items-center">
                  <input
                    className="h-12 w-full rounded-xl bg-ivory-canvas/60 pl-4 pr-11 text-left font-body-md text-body-md text-warm-ink shadow-inner outline-hidden transition-all duration-200 placeholder:text-muted-rosewood/50 focus:bg-white focus:shadow-md"
                    dir="ltr"
                    id="username"
                    name="username"
                    autoComplete="username"
                    placeholder={setupRequired ? undefined : '0770 123 4567'}
                    autoCapitalize="none"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                  <Icon name="badge" className="pointer-events-none absolute right-3.5 text-[20px] text-muted-rosewood" />
                </div>
              </div>
              <div className="space-y-2">
                <label className="block font-label-lg text-label-lg font-medium text-warm-ink" htmlFor="password">
                  كلمة المرور
                </label>
                <div className="relative flex items-center">
                  <input
                    className="h-12 w-full rounded-xl bg-ivory-canvas/60 pl-11 pr-11 text-left font-body-md text-body-md text-warm-ink shadow-inner outline-hidden transition-all duration-200 focus:bg-white focus:shadow-md"
                    dir="ltr"
                    id="password"
                    name="password"
                    autoComplete={setupRequired ? 'new-password' : 'current-password'}
                    required
                    type={show ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <Icon name="key" className="pointer-events-none absolute right-3.5 text-[20px] text-muted-rosewood" />
                  <button
                    aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-3 flex items-center justify-center rounded-lg p-1.5 text-muted-rosewood transition-colors hover:bg-blush-surface hover:text-imperial-burgundy"
                    onClick={() => setShow((v) => !v)}
                    type="button"
                  >
                    <Icon name={show ? 'visibility_off' : 'visibility'} className="text-[20px]" />
                  </button>
                </div>
              </div>
              <div className="pt-2">
                <button
                  className="group relative flex h-12 w-full items-center justify-center gap-3 overflow-hidden rounded-xl bg-imperial-burgundy font-label-lg text-label-lg font-semibold text-surface-bright shadow-[0_4px_16px_rgba(78,24,37,0.28)] transition-all duration-200 hover:bg-burgundy-600 active:translate-y-px disabled:opacity-60"
                  type="submit"
                  disabled={busy}
                >
                  <span className="absolute -right-full top-0 h-full w-1/2 skew-x-[-25deg] bg-linear-to-l from-transparent via-champagne-gold/25 to-transparent transition-all duration-700 group-hover:right-[150%]" />
                  <span className="relative z-10 flex items-center gap-2">
                    {busy ? <Icon name="progress_activity" className="animate-spin text-[18px]" /> : null}
                    <span>{setupRequired ? 'إنشاء الحساب والدخول' : 'دخول إلى لوحة التحكم'}</span>
                    <Icon name="arrow_back" className="text-[18px] transition-transform group-hover:-translate-x-1" />
                  </span>
                </button>
              </div>
            </form>

            {!setupRequired && (
              <p className="mt-6 text-center">
                <Link
                  href="/admin/forgot-password"
                  className="font-label-md text-label-md text-imperial-burgundy underline-offset-4 hover:underline"
                >
                  نسيت كلمة المرور؟
                </Link>
              </p>
            )}
          </div>
          <p className="pointer-events-none absolute inset-x-0 bottom-6 px-4 text-center font-label-sm text-label-sm tracking-wide text-muted-rosewood/70">
            آيريس ستور © {new Date().getFullYear()}
          </p>
        </div>
      </main>
    </div>
  );
}

function SetupField({
  id,
  label,
  icon,
  value,
  onChange,
  ltr,
  autoComplete,
  optional,
}: {
  id: string;
  label: string;
  icon: string;
  value: string;
  onChange: (v: string) => void;
  ltr?: boolean;
  autoComplete: string;
  optional?: boolean;
}) {
  return (
    <div className="space-y-2">
      <label className="block font-label-lg text-label-lg font-medium text-warm-ink" htmlFor={id}>
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          className={`h-12 w-full rounded-xl bg-ivory-canvas/60 pl-4 pr-11 font-body-md text-body-md text-warm-ink shadow-inner outline-hidden transition-all duration-200 focus:bg-white focus:shadow-md ${ltr ? 'text-left' : ''}`}
          dir={ltr ? 'ltr' : undefined}
          id={id}
          autoComplete={autoComplete}
          required={!optional}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <Icon name={icon} className="pointer-events-none absolute right-3.5 text-[20px] text-muted-rosewood" />
      </div>
    </div>
  );
}
