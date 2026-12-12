import type { NextConfig } from 'next';
import { join } from 'node:path';

const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: join(import.meta.dirname, '../..'),
  poweredByHeader: false,
  reactStrictMode: true,
  images: { unoptimized: true },
  // رفع فيديو المنتج حتى 40 ميغابايت يمر عبر proxy.ts عند التحويل إلى الخادم
  experimental: { proxyClientMaxBodySize: '45mb' },
  async redirects() {
    return [
      // لا حسابات زبائن: الروابط القديمة تذهب إلى «حسابي»، ولا شاشات تحقق ثنائي للإدارة
      { source: '/login', destination: '/account', permanent: true },
      { source: '/verify', destination: '/account', permanent: true },
      { source: '/admin/2fa', destination: '/admin/login', permanent: true },
      { source: '/admin/password-reset', destination: '/admin/login', permanent: true },
    ];
  },
};

export default config;
