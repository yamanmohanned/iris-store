'use client';

import Link from 'next/link';

export default function PageError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="font-headline-sm text-headline-sm font-semibold text-deep-oxblood">تعذر عرض هذه الصفحة</h1>
      <p className="font-body-sm text-body-sm text-muted-rosewood">حدث خطأ غير متوقع. حاول مجدداً أو ارجع إلى الرئيسية.</p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-xl bg-imperial-burgundy px-5 py-2.5 font-label-lg text-label-lg text-ivory-canvas"
        >
          إعادة المحاولة
        </button>
        <Link href="/" className="font-label-lg text-label-lg text-imperial-burgundy underline underline-offset-4">
          الرئيسية
        </Link>
      </div>
    </main>
  );
}
