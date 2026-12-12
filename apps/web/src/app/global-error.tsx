'use client';

/** حين يتعذر حتى تخطيط الصفحة (خادم المتجر متوقف): رسالة بلا أي اعتماد على الكتالوج. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="ar" dir="rtl">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: '#FBF6EF',
          color: '#2A030D',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <main style={{ textAlign: 'center', padding: 24 }}>
          <h1 style={{ fontSize: 22 }}>المتجر غير متاح مؤقتاً</h1>
          <p>نعمل على إعادته. حاول بعد قليل.</p>
          <button
            type="button"
            onClick={reset}
            style={{ padding: '10px 24px', borderRadius: 12, border: 0, background: '#4E1825', color: '#FBF6EF', fontSize: 16 }}
          >
            إعادة المحاولة
          </button>
        </main>
      </body>
    </html>
  );
}
