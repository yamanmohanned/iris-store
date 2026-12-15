'use client';

import { MIN_PASSWORD, passwordProblem } from '@iris/shared';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Redirect } from '@/components/common/Redirect';
import { Icon } from '@/components/common/Icon';
import { useAdminAuth } from '@/state/adminAuth';
import { AuthError, AuthLabel, AuthShell, authButton, authInput } from './AuthShell';

/** كلمة المرور المؤقتة (من إعداد الخادم) يجب تغييرها قبل أي شيء آخر؛ الخادم يحجب كل مسارات اللوحة حتى تُغيَّر. */
export default function SetPassword() {
  const { admin, stage, changePassword, refresh, signOut } = useAdminAuth();
  const router = useRouter();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (stage === 'checking') return null;
  if (!admin) return <Redirect to="/admin/login" />;
  if (!admin.mustChangePassword) return <Redirect to="/admin" />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const problem = passwordProblem(next, admin.username);
    if (problem) return setError(problem);
    if (next !== confirm) return setError('تأكيد كلمة المرور غير مطابق.');
    setBusy(true);
    try {
      await changePassword(current, next);
      await refresh();
      router.replace('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تغيير كلمة المرور.');
      setBusy(false);
    }
  };

  return (
    <AuthShell title="اختر كلمة مرور جديدة" subtitle="كلمة المرور الحالية مؤقتة. غيّرها الآن للمتابعة إلى لوحة الإدارة.">
      {error && <AuthError>{error}</AuthError>}
      <form className="space-y-5" onSubmit={(e) => void submit(e)}>
        <div>
          <AuthLabel htmlFor="temp-current">كلمة المرور المؤقتة</AuthLabel>
          <input
            id="temp-current"
            className={authInput}
            dir="ltr"
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </div>
        <div>
          <AuthLabel htmlFor="temp-next">كلمة المرور الجديدة</AuthLabel>
          <input
            id="temp-next"
            className={authInput}
            dir="ltr"
            type="password"
            autoComplete="new-password"
            required
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
          <p className="mt-1.5 font-label-sm text-label-sm text-muted-rosewood">
            {MIN_PASSWORD} أحرف على الأقل، ليست شائعة ولا أرقاماً متتالية.
          </p>
        </div>
        <div>
          <AuthLabel htmlFor="temp-confirm">أعد كتابة كلمة المرور</AuthLabel>
          <input
            id="temp-confirm"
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
          حفظ والمتابعة
        </button>
        <button
          type="button"
          onClick={() => void signOut()}
          className="w-full text-center font-label-md text-label-md text-muted-rosewood hover:text-imperial-burgundy"
        >
          تسجيل الخروج
        </button>
      </form>
    </AuthShell>
  );
}
