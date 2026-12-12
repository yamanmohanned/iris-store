/** يحوّل رقم الهاتف العراقي إلى الصيغة 07XXXXXXXXX أو يعيد null. */
export function normalizeIraqiPhone(value: unknown): string | null {
  let d = String(value ?? '').replace(/\D+/g, '');
  if (d.startsWith('00964')) d = d.slice(5);
  else if (d.startsWith('964')) d = d.slice(3);
  if (d.length === 10 && d[0] === '7') d = `0${d}`;
  return /^07\d{9}$/.test(d) ? d : null;
}

export const isValidIraqiPhone = (raw: string): boolean => normalizeIraqiPhone(raw) !== null;
