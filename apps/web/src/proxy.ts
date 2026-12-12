/**
 * 1) ترويسات أمان الصفحات: سياسة أمان محتوى بـ nonce لكل طلب.
 * 2) /api و/uploads تُحوَّل إلى خادم NestJS (API_INTERNAL_URL، يُقرأ وقت التشغيل لا وقت البناء).
 *    في الإنتاج يوجّه Caddy هذين المسارين إلى الخادم مباشرة قبل أن يصلا إلى هنا؛ هذا التحويل
 *    يخدم التطوير المحلي والاختبارات وأي تشغيل للواجهة وحدها.
 */
import { NextResponse, type NextRequest } from 'next/server';

const dev = process.env.NODE_ENV !== 'production';

function policy(nonce: string): string {
  return [
    "default-src 'self'",
    // wasm-unsafe-eval: تشغيل MediaPipe (WebAssembly) في الاستيراد فقط؛ unsafe-eval للتطوير وحده (React Refresh)
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ''}`,
    // React والهوية (الخطوط المرفوعة) تضع أنماطاً مضمّنة
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' https://*.cdninstagram.com https://*.fbcdn.net${dev ? ' ws: wss:' : ''}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

export function proxy(request: NextRequest) {
  // methods the proxy cannot forward (TRACE…) and malformed percent-encoding are refused cleanly instead of surfacing as a 500
  if (!METHODS.has(request.method)) return new NextResponse(null, { status: 405, headers: { Allow: [...METHODS].join(', ') } });
  const { pathname, search } = request.nextUrl;
  try {
    decodeURI(pathname);
  } catch {
    return new NextResponse('Bad Request', { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  if (pathname.startsWith('/api/') || pathname.startsWith('/uploads/')) {
    const api = process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000';
    return NextResponse.rewrite(new URL(`${pathname}${search}`, api));
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = policy(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  if (process.env.SITE_URL?.startsWith('https://')) response.headers.set('Strict-Transport-Security', 'max-age=31536000');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|fonts/|images/|brand/|vendor/|favicon|apple-touch-icon|site.webmanifest).*)'],
};
