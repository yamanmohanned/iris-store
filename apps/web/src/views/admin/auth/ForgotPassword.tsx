'use client';

import { passwordProblem, toE164 } from '@iris/shared';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Field, inputClass } from '@/components/admin/ui';
import { Icon } from '@/components/common/Icon';
import { api } from '@/lib/api';
import { AuthShell } from './AuthShell';

const RESEND_SECONDS = 60;

/**
 * استرجاع كلمة المرور بالرسائل القصيرة: (1) رقم الهاتف ← (2) الرمز وكلمة المرور الجديدة مرتين.
 * الرسالة بعد الطلب واحدة دائماً حتى لا يُعرف إن كان الرقم مسجلاً.
 */
export default function ForgotPassword() {
  const [step, setStep] = useState<'phone' | 'code' | 'done'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const request = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!toE164(phone)) return setError('اكتب رقماً عراقياً صحيحاً: 07XX XXX XXXX');
    setError(undefined);
    setBusy(true);
    try {
      const reply = await api<{ message: string; resendAfter: number }>('auth/forgot-password', { method: 'POST', body: { phone } });
      setNotice(reply.message);
      setWait(reply.resendAfter || RESEND_SECONDS);
      setStep('code');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال الطلب.');
    } finally {
      setBusy(false);
    }
  };

  const reset = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) return setError('الرمز مكوّن من 6 أرقام.');
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== confirm) return setError('تأكيد كلمة المرور غير مطابق.');
    setError(undefined);
    setBusy(true);
    try {
      await api('auth/reset-password', { method: 'POST', body: { phone, code: code.trim(), password, confirm } });
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تعيين كلمة المرور.');
    } finally {
      setBusy(false);
    }
  };

  const alert = error && (
    <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl bg-semantic-error-bg p-4 text-semantic-error">
      <Icon name="error" fill className="mt-0.5 shrink-0 text-[20px]" />
      <p className="flex-1 font-body-sm text-body-sm leading-snug">{error}</p>
    </div>
  );

  if (step === 'done') {
    return (
      <AuthShell title="تم تغيير كلمة المرور" subtitle="أُنهيت كل الجلسات القديمة. سجّل الدخول بكلمة المرور الجديدة.">
        <Link
          href="/admin/login"
          className="flex h-12 w-full items-center justify-center rounded-xl bg-imperial-burgundy font-label-lg text-label-lg font-semibold text-surface-bright"
        >
          العودة لتسجيل الدخول
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="استرجاع كلمة المرور" subtitle={step === 'phone' ? 'اكتب رقم هاتف حسابك وسنرسل إليه رمزاً من 6 أرقام.' : undefined}>
      {alert}
      {step === 'phone' ? (
        <form className="space-y-5" onSubmit={(e) => void request(e)} noValidate>
          <Field label="رقم الهاتف">
            <input
              className={inputClass}
              dir="ltr"
              inputMode="tel"
              autoComplete="tel"
              placeholder="07XX XXX XXXX"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>
          <Button type="submit" busy={busy} icon="sms" className="h-12 w-full">
            إرسال الرمز
          </Button>
        </form>
      ) : (
        <form className="space-y-5" onSubmit={(e) => void reset(e)} noValidate>
          <p role="status" className="rounded-xl bg-blush-surface/70 p-3.5 font-body-sm text-body-sm text-warm-ink">
            {notice}
          </p>
          <Field label="الرمز (6 أرقام)">
            <input
              className={inputClass}
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
          </Field>
          <Field label="كلمة المرور الجديدة" hint="10 أحرف على الأقل.">
            <input
              className={inputClass}
              dir="ltr"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Field label="أعد كتابة كلمة المرور">
            <input
              className={inputClass}
              dir="ltr"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </Field>
          <Button type="submit" busy={busy} icon="lock_reset" className="h-12 w-full">
            تعيين كلمة المرور
          </Button>
          <Button variant="ghost" disabled={wait > 0 || busy} onClick={() => void request()} className="w-full">
            {wait > 0 ? `إعادة إرسال الرمز بعد ${wait} ثانية` : 'إعادة إرسال الرمز'}
          </Button>
        </form>
      )}
      <p className="mt-6 text-center font-label-md text-label-md">
        <Link href="/admin/login" className="text-imperial-burgundy underline-offset-4 hover:underline">
          العودة لتسجيل الدخول
        </Link>
      </p>
    </AuthShell>
  );
}
