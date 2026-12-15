/** محافظات العراق (18 رسمية + حلبجة). `value` هو ما يُخزَّن في الطلب ويُستخدم مفتاحاً لأجور التوصيل الخاصة. */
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
  { value: 'صلاح الدين', label: 'صلاح الدين' },
  { value: 'بابل', label: 'بابل' },
  { value: 'كربلاء', label: 'كربلاء المقدسة' },
  { value: 'النجف الأشرف', label: 'النجف الأشرف' },
  { value: 'واسط', label: 'واسط' },
  { value: 'ذي قار', label: 'ذي قار' },
  { value: 'ميسان', label: 'ميسان' },
  { value: 'المثنى', label: 'المثنى' },
  { value: 'القادسية', label: 'القادسية' },
  { value: 'حلبجة', label: 'حلبجة' },
] as const;

export const isGovernorate = (value: string): boolean => GOVERNORATES.some((g) => g.value === value);
