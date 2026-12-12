import { brandingCss } from '@iris/shared';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { Providers } from '@/components/app/Providers';
import { getCatalogData } from '@/server/api';
import { isMobileRequest } from '@/server/device';
import { siteUrl } from '@/server/site';
import '@/styles/fonts.css';
import '@/styles/index.css';

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(siteUrl() || 'http://localhost:3000'),
    title: 'آيريس ستور | إكسسوارات — التفاصيل تصنع الفرق',
    manifest: '/site.webmanifest',
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: 'any' },
        { url: '/favicon-32.png', type: 'image/png', sizes: '32x32' },
      ],
      apple: '/apple-touch-icon.png',
    },
    ...(siteUrl() ? {} : { robots: { index: false, follow: false } }),
  };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#2A030D' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [catalog, mobile, h] = await Promise.all([getCatalogData(), isMobileRequest(), headers()]);
  const nonce = h.get('x-nonce') ?? undefined;
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/material-symbols-outlined.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/ibm-plex-sans-arabic-400-arabic.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/el-messiri-arabic.woff2" as="font" type="font/woff2" crossOrigin="" />
        {/* خطوط الهوية المرفوعة («الإعدادات ← الهوية») مع أول رسم */}
        <style id="iris-branding" nonce={nonce} dangerouslySetInnerHTML={{ __html: brandingCss(catalog.settings.branding) }} />
      </head>
      <body className="font-body-md text-on-surface antialiased">
        <Providers catalog={catalog} mobile={mobile}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
