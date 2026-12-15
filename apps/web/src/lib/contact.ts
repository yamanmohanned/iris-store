import { useCatalog } from '@/data/catalog';

/**
 * روابط التواصل من إعدادات المتجر (لوحة الإدارة ← إعدادات المتجر) — المصدر الوحيد لأرقام وحسابات الدار.
 * كانت الصفحات تحتوي أرقاماً تجريبية ثابتة (بعضها لدولة أخرى) فتذهب رسائل الزبائن إلى رقم خاطئ.
 */
export interface ContactLinks {
  /** رابط واتساب، أو null إن لم يُضبط الرقم */
  whatsapp: (text?: string) => string | null;
  /** رابط اتصال هاتفي: هاتف المتجر العام، وإن لم يُضبط فرقم واتساب */
  phone: string | null;
  /** رقم الاتصال للعرض: ‎+964 770 123 4567 */
  phoneDisplay: string | null;
  /** رقم واتساب للعرض */
  whatsappDisplay: string | null;
  email: string | null;
  address: string | null;
  instagram: string | null;
  instagramHandle: string | null;
}

const display = (digits: string) =>
  digits ? `+${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`.trim() : null;

export function contactLinks(settings: {
  whatsapp?: string;
  instagram?: string;
  phone?: string;
  email?: string;
  address?: string;
}): ContactLinks {
  const wa = (settings.whatsapp ?? '').replace(/\D/g, '');
  const phone = (settings.phone ?? '').replace(/\D/g, '') || wa;
  const handle = (settings.instagram ?? '').replace(/^@/, '').trim();
  const email = (settings.email ?? '').trim();
  const address = (settings.address ?? '').trim();
  return {
    whatsapp: (text) => (wa ? `https://wa.me/${wa}${text ? `?text=${encodeURIComponent(text)}` : ''}` : null),
    phone: phone ? `tel:+${phone}` : null,
    phoneDisplay: display(phone),
    whatsappDisplay: display(wa),
    email: email ? `mailto:${email}` : null,
    address: address || null,
    instagram: handle ? `https://instagram.com/${handle}` : null,
    instagramHandle: handle || null,
  };
}

export function useContactLinks(): ContactLinks {
  return contactLinks(useCatalog().settings);
}

/** رسالة واتساب جاهزة لطلب قطعة: الاسم والرمز. */
export const productOrderMessage = (p: { shortName: string; sku: string }) =>
  `مرحباً آيريس، أود طلب «${p.shortName}» (رمز القطعة: ${p.sku}).`;
