/** يحوّل رقم الهاتف العراقي إلى الصيغة 07XXXXXXXXX أو يعيد null. */
export function normalizeIraqiPhone(value: unknown): string | null {
  let d = String(value ?? '').replace(/\D+/g, '');
  if (d.startsWith('00964')) d = d.slice(5);
  else if (d.startsWith('964')) d = d.slice(3);
  if (d.length === 10 && d[0] === '7') d = `0${d}`;
  return /^07\d{9}$/.test(d) ? d : null;
}

export const isValidIraqiPhone = (raw: string): boolean => normalizeIraqiPhone(raw) !== null;

/** الصيغة الدولية المخزَّنة لهاتف حساب الإدارة: +9647XXXXXXXXX (أو null إن لم يكن رقماً عراقياً صحيحاً). */
export function toE164Iraqi(value: unknown): string | null {
  const local = normalizeIraqiPhone(value);
  return local ? `+964${local.slice(1)}` : null;
}

/** للعرض: +964 7XX XXX XXXX */
export function formatE164Iraqi(e164: string): string {
  const d = e164.replace(/\D/g, '');
  return d.length === 13 ? `+${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}` : e164;
}
