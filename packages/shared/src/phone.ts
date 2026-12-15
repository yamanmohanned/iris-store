/** يحوّل رقم الهاتف العراقي إلى الصيغة 07XXXXXXXXX أو يعيد null. */
export function normalizeIraqiPhone(value: unknown): string | null {
  let d = String(value ?? '').replace(/\D+/g, '');
  if (d.startsWith('00964')) d = d.slice(5);
  else if (d.startsWith('964')) d = d.slice(3);
  if (d.length === 10 && d[0] === '7') d = `0${d}`;
  return /^07\d{9}$/.test(d) ? d : null;
}

export const isValidIraqiPhone = (raw: string): boolean => normalizeIraqiPhone(raw) !== null;

/** الصيغة الدولية E.164 لرقم عراقي: +9647XXXXXXXXX (أو null). تُخزَّن بها أرقام المديرين. */
export function toE164(value: unknown): string | null {
  const local = normalizeIraqiPhone(value);
  return local ? `+964${local.slice(1)}` : null;
}

/** +964 7XX XXX XXXX للعرض. */
export function displayE164(e164: string): string {
  const d = e164.replace(/\D/g, '');
  return d.length === 13 ? `+${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}` : e164;
}

/** قناع للعرض بعد الإدخال: +964 7•• ••• 1234 */
export function maskE164(e164: string): string {
  const d = e164.replace(/\D/g, '');
  return d.length === 13 ? `+${d.slice(0, 3)} ${d[3]}•• ••• ${d.slice(9)}` : '•••';
}
