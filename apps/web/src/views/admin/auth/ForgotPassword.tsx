'use client';

import { MIN_PASSWORD, passwordProblem, toE164Iraqi } from '@iris/shared';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { Icon } from '@/components/common/Icon';
import { api } from '@/lib/api';
import { AuthError, AuthLabel, AuthShell, authButton, authInput } from './AuthShell';

const RESEND_SECONDS = 60;

/**
 * استعادة كلمة مرور الإدارة برمز يصل برسالة قصيرة إلى الهاتف المسجَّل للحساب.
 * الرسالة بعد طلب الرمز واحدة دائماً حتى لا يُعرف أي الأرقام مسجَّل.
 */
export default function ForgotPassword() {
  const [stage, setStage] = useState<'phone' | 'code' | 'done'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [wait, setWait] = useState(0);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const request = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    if (!toE164Iraqi(phone)) return setError('أدخل رقم هاتف عراقي صحيحاً، مثال: 0770 123 4567');
    setBusy(true);
    try {
      const reply = await api<{ message: string }>('auth/password-reset/request', { method: 'POST', body: { phone } });
      setInfo(reply.message);
      setStage('code');
      setWait(RESEND_SECONDS);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال الطلب.');
    } finally {
      setBusy(false);
    }
  };

  const confirmReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(code.trim())) return setError('الرمز مكوّن من 6 أرقام.');
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== confirm) return setError('تأكيد كلمة المرور غير مطابق.');
    setBusy(true);
    try {
      await api('auth/password-reset/confirm', { method: 'POST', body: { phone, code: code.trim(), password, confirm } });
      setStage('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تغيير كلمة المرور.');
    } finally {
      setBusy(false);
    }
  };

  if (stage === 'done') {
    return (
      <AuthShell title="تم تغيير كلمة المرور" subtitle="أُنهيت كل الجلسات المفتوحة، وأُرسل تنبيه إلى هاتفك.">
        <Link href="/admin/login" className={authButton}>
          العودة إلى تسجيل الدخول
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="استعادة كلمة المرور"
      subtitle={
        stage === 'phone' ? 'أدخل رقم الهاتف المسجَّل لحسابك وسنرسل إليه رمزاً من 6 أرقام.' : 'أدخل الرمز الذي وصلك واختر كلمة مرور جديدة.'
      }
    >
      {error && <AuthError>{error}</AuthError>}
      {stage === 'phone' ? (
        <form className="space-y-5" onSubmit={(e) => void request(e)}>
          <div>
            <AuthLabel htmlFor="reset-phone">رقم الهاتف</AuthLabel>
            <input
              id="reset-phone"
              className={authInput}
              dir="ltr"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0770 123 4567"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <button className={authButton} type="submit" disabled={busy}>
            {busy && <Icon name="progress_activity" className="animate-spin text-[18px]" />}
            إرسال الرمز
          </button>
        </form>
      ) : (
        <form className="space-y-5" onSubmit={(e) => void confirmReset(e)}>
          {info && (
            <p role="status" className="rounded-xl bg-blush-surface/70 p-3.5 font-label-md text-label-md leading-relaxed text-warm-ink">
              {info}
            </p>
          )}
          <div>
            <AuthLabel htmlFor="reset-code">الرمز (6 أرقام)</AuthLabel>
            <input
              id="reset-code"
              className={`${authInput} tracking-[0.4em]`}
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
          </div>
          <div>
            <AuthLabel htmlFor="reset-password">كلمة المرور الجديدة</AuthLabel>
            <input
              id="reset-password"
              className={authInput}
              dir="ltr"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p className="mt-1.5 font-label-sm text-label-sm text-muted-rosewood">{MIN_PASSWORD} أحرف على الأقل.</p>
          </div>
          <div>
            <AuthLabel htmlFor="reset-confirm">أعد كتابة كلمة المرور</AuthLabel>
            <input
              id="reset-confirm"
              className={authInput}
              dir="ltr"
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          <button className={authButton} type="submit" disabled={busy}>
            {busy && <Icon name="progress_activity" className="animate-spin text-[18px]" />}
            تغيير كلمة المرور
          </button>
          <button
            type="button"
            disabled={wait > 0 || busy}
            onClick={() => void request()}
            className="w-full text-center font-label-md text-label-md text-imperial-burgundy underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-muted-rosewood disabled:no-underline"
          >
            {wait > 0 ? `إعادة إرسال الرمز بعد ${wait} ثانية` : 'إعادة إرسال الرمز'}
          </button>
        </form>
      )}
      <p className="mt-6 text-center">
        <Link href="/admin/login" className="font-label-md text-label-md text-muted-rosewood hover:text-imperial-burgundy">
          العودة إلى تسجيل الدخول
        </Link>
      </p>
    </AuthShell>
  );
}
