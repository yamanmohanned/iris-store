'use client';

import { brandingCss } from '@iris/shared';
import { useEffect } from 'react';
import { useBranding } from './BrandLogo';

/** يطبّق تغييرات الهوية فوراً دون إعادة تحميل (أول رسم يأتي من الخادم في app/layout.tsx). */
export function BrandingRuntime() {
  const branding = useBranding();

  useEffect(() => {
    const css = brandingCss(branding);
    const style = document.getElementById('iris-branding');
    if (style) style.textContent = css;
    for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]')) {
      link.dataset.default ??= link.getAttribute('href') ?? '';
      link.href = branding.logo || link.dataset.default;
    }
  }, [branding]);

  return null;
}
