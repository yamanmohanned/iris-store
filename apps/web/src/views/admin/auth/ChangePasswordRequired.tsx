'use client';

import { passwordProblem } from '@iris/shared';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button, Field, inputClass } from '@/components/admin/ui';
import { Icon } from '@/components/common/Icon';
import { Redirect } from '@/components/common/Redirect';
import { useAdminAuth } from '@/state/adminAuth';
import { AuthShell } from './AuthShell';

/** أول دخول بكلمة مرور أولية: لا يُسمح بغير هذه الصفحة حتى تُعيَّن كلمة مرور جديدة. */
export default function ChangePasswordRequired() {
  const { admin, stage, changePassword, signOut } = useAdminAuth();
  const router = useRouter();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (stage === 'checking') return null;
  if (!admin) return <Redirect to="/admin/login" />;
  if (!admin.mustChangePassword) return <Redirect to="/admin" />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(next, admin.username);
    if (problem) return setError(problem);
    if (next !== confirm) return setError('تأكيد كلمة المرور غير مطابق.');
    setError(undefined);
    setBusy(true);
    try {
      await changePassword(current, next);
      router.replace('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تغيير كلمة المرور.');
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="تعيين كلمة مرور جديدة"
      subtitle="هذا أول دخول لك. اختر كلمة مرور خاصة بك (10 أحرف على الأقل) قبل متابعة لوحة الإدارة."
    >
      {error && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl bg-semantic-error-bg p-4 text-semantic-error">
          <Icon name="error" fill className="mt-0.5 shrink-0 text-[20px]" />
          <p className="flex-1 font-body-sm text-body-sm leading-snug">{error}</p>
        </div>
      )}
      <form className="space-y-5" onSubmit={(e) => void submit(e)} noValidate>
        <Field label="كلمة المرور الحالية (الأولية)">
          <input
            className={inputClass}
            dir="ltr"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </Field>
        <Field label="كلمة المرور الجديدة">
          <input
            className={inputClass}
            dir="ltr"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </Field>
        <Field label="أعد كتابة كلمة المرور الجديدة">
          <input
            className={inputClass}
            dir="ltr"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </Field>
        <Button type="submit" busy={busy} disabled={!current || !next} icon="lock_reset" className="h-12 w-full">
          حفظ والمتابعة
        </Button>
      </form>
      <p className="mt-6 text-center">
        <button type="button" className="font-label-md text-label-md text-muted-rosewood hover:underline" onClick={() => void signOut()}>
          تسجيل الخروج
        </button>
      </p>
    </AuthShell>
  );
}
