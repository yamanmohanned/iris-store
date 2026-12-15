import { normalizeIraqiPhone, type StoreSettings } from '@iris/shared';
import { useCatalog } from '@/data/catalog';

/**
 * روابط التواصل من إعدادات المتجر (لوحة الإدارة ← المتجر والتوصيل) — المصدر الوحيد لأرقام وحسابات الدار.
 * رقم واتساب ورقم الاتصال العام حقلان منفصلان؛ وهاتف دخول الإدارة الخاص لا يصل إلى هنا أبداً.
 */
export interface ContactLinks {
  /** رابط واتساب، أو null إن لم يُضبط الرقم */
  whatsapp: (text?: string) => string | null;
  /** رقم واتساب للعرض: ‎+964 770 123 4567 */
  whatsappDisplay: string | null;
  /** رابط اتصال هاتفي (tel:) — من «رقم الاتصال» وإلا من رقم واتساب */
  phone: string | null;
  /** رقم الاتصال للعرض */
  phoneDisplay: string | null;
  email: string | null;
  address: string | null;
  instagram: string | null;
  instagramHandle: string | null;
}

const international = (digits: string) =>
  digits ? `+${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`.trim() : null;

export function contactLinks(settings: Pick<StoreSettings, 'whatsapp' | 'instagram' | 'phone' | 'email' | 'address'>): ContactLinks {
  const wa = (settings.whatsapp ?? '').replace(/\D/g, '');
  const handle = (settings.instagram ?? '').replace(/^@/, '').trim();
  const local = normalizeIraqiPhone(settings.phone);
  const callDigits = local ? `964${local.slice(1)}` : (settings.phone ?? '').replace(/\D/g, '') || wa;
  const email = (settings.email ?? '').trim();
  const address = (settings.address ?? '').trim();
  return {
    whatsapp: (text) => (wa ? `https://wa.me/${wa}${text ? `?text=${encodeURIComponent(text)}` : ''}` : null),
    whatsappDisplay: international(wa),
    phone: callDigits ? `tel:+${callDigits}` : null,
    phoneDisplay: international(callDigits),
    email: email || null,
    address: address || null,
    instagram: handle ? `https://instagram.com/${handle}` : null,
    instagramHandle: handle || null,
  };
}

export function useContactLinks(): ContactLinks {
  return contactLinks(useCatalog().settings);
}
