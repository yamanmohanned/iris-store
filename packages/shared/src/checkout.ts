/**
 * محافظات العراق التي يوصل إليها المتجر (19 محافظة تشمل حلبجة). value هو ما يُحفظ في الطلب.
 * المالك يعدّل أجور كل محافظة أو يوقفها من إعدادات المتجر (StoreSettings.deliveryZones).
 */
export const GOVERNORATES = [
  { value: 'بغداد', label: 'بغداد (العاصمة)' },
  { value: 'نينوى', label: 'نينوى' },
  { value: 'البصرة', label: 'البصرة' },
  { value: 'أربيل', label: 'أربيل' },
  { value: 'السليمانية', label: 'السليمانية' },
  { value: 'دهوك', label: 'دهوك' },
  { value: 'كركوك', label: 'كركوك' },
  { value: 'الأنبار', label: 'الأنبار' },
  { value: 'ديالى', label: 'ديالى' },
  { value: 'بابل', label: 'بابل' },
  { value: 'كربلاء', label: 'كربلاء المقدسة' },
  { value: 'النجف الأشرف', label: 'النجف الأشرف' },
  { value: 'واسط', label: 'واسط' },
  { value: 'ذي قار', label: 'ذي قار' },
  { value: 'ميسان', label: 'ميسان' },
  { value: 'المثنى', label: 'المثنى' },
  { value: 'القادسية', label: 'القادسية' },
  { value: 'صلاح الدين', label: 'صلاح الدين' },
  { value: 'حلبجة', label: 'حلبجة' },
] as const;

export type Governorate = (typeof GOVERNORATES)[number]['value'];

export const isGovernorate = (value: unknown): value is Governorate => GOVERNORATES.some((g) => g.value === value);

/** تخصيص المالك لمحافظة: أجور مختلفة عن العامة، أو إيقاف التوصيل إليها. */
export interface DeliveryZone {
  fee?: number;
  disabled?: boolean;
}

interface ZoneSettings {
  shippingFee: number;
  deliveryZones?: Record<string, DeliveryZone>;
}

/** أجور التوصيل لمحافظة: أجورها الخاصة إن حدّدها المالك، وإلا الأجور العامة. */
export function shippingFeeFor(settings: ZoneSettings, governorate: string): number {
  return settings.deliveryZones?.[governorate]?.fee ?? settings.shippingFee;
}

/** المحافظات التي يقبل المتجر الطلب إليها (غير الموقوفة). */
export function deliverableGovernorates(settings: Pick<ZoneSettings, 'deliveryZones'>) {
  return GOVERNORATES.filter((g) => !settings.deliveryZones?.[g.value]?.disabled);
}
