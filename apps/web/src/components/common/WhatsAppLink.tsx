'use client';

import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import { useContactLinks } from '@/lib/contact';

/**
 * رابط واتساب الدار من إعدادات المتجر. إن لم يضبط المالك الرقم بعد يصبح رابطاً لصفحة «تواصل معنا»
 * بدل رقم تجريبي لا يملكه أحد.
 */
export function WhatsAppLink({
  text,
  className,
  style,
  children,
  hideWhenUnset,
  'aria-label': ariaLabel,
}: {
  /** نص الرسالة الجاهز */
  text?: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  'aria-label'?: string;
  /** بلا رقم في الإعدادات: لا يظهر الرابط (بدل أن يقود إلى صفحة التواصل) */
  hideWhenUnset?: boolean;
}) {
  const href = useContactLinks().whatsapp(text ?? 'مرحباً آيريس، لدي استفسار');
  if (!href) {
    if (hideWhenUnset) return null;
    return (
      <Link href="/contact" className={className} style={style} aria-label={ariaLabel}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className} style={style} aria-label={ariaLabel}>
      {children}
    </a>
  );
}
