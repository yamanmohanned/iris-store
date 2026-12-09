/**
 * Input validators ported from PHP `lib.php` (iris_str / iris_int / iris_image / iris_slug / iris_phone).
 * Messages (Arabic) and edge-case behaviour intentionally match the PHP reference.
 */
import { fail } from './fail.js';

/** PHP `empty()`: null, false, 0, 0.0, "", "0" and empty arrays are empty. */
export function empty(v: unknown): boolean {
  if (v === null || v === undefined || v === false || v === 0 || v === '' || v === '0') return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v as object).length === 0; // JSON {} decodes to an empty PHP array
  return false;
}

/** PHP `is_array()` for decoded JSON: both JSON arrays and JSON objects are PHP arrays. */
export const isArr = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object';

/** PHP `trim()` default character set (space, \t, \n, \r, \0, \x0B). */
const phpTrim = (s: string) => s.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');

/** PHP 8 `strtolower` / `strtoupper` are ASCII-only. */
export const asciiLower = (s: string) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
export const asciiUpper = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 32));

/** Code-point length (PHP `mb_strlen(..., 'UTF-8')`). */
export const mbLen = (s: string) => [...s].length;

/** Trimmed text without control characters; strings and numbers only. */
export function str(value: unknown, max: number, required = false, label = 'الحقل'): string {
  const raw = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  // eslint-disable-next-line no-control-regex
  const v = phpTrim(raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ''));
  if (required && v === '') fail(`${label} مطلوب.`);
  if (mbLen(v) > max) fail(`${label} أطول من المسموح (${max} حرفاً).`);
  return v;
}

const NUMERIC = /^[ \t\n\r\v\f]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?[ \t\n\r\v\f]*$/;

/** PHP `is_numeric()` for decoded JSON values. */
export function isNumeric(v: unknown): boolean {
  if (typeof v === 'number') return Number.isFinite(v);
  return typeof v === 'string' && NUMERIC.test(v);
}

/** PHP `round()`: halves round away from zero. */
const roundHalfAway = (n: number) => (n < 0 ? -Math.round(-n) : Math.round(n));

export function int(value: unknown, min: number, max: number, label = 'الرقم'): number {
  if (!isNumeric(value)) fail(`${label} يجب أن يكون رقماً.`);
  const n = roundHalfAway(Number(value));
  if (n < min || n > max) fail(`${label} خارج النطاق المسموح.`);
  return n;
}

/** PHP `(int)` cast of a decoded JSON value (leading-numeric strings, floats truncate). */
export function phpInt(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.trunc(v) : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const m = /^[ \t\n\r\v\f]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(v);
    return m ? Math.trunc(Number(m[0])) : 0;
  }
  return 0;
}

/** Image/media URL: a site-relative path or an https URL; never `//host`, backslashes, `..`, spaces, quotes or angle brackets. */
export function mediaUrl(value: unknown, label = 'رابط الصورة'): string {
  const url = str(value, 500, false, label);
  if (url === '') return '';
  if (url.includes('..') || url.includes('\\')) fail(`${label}: الرابط غير صالح.`);
  if (url[0] === '/' && (url.length === 1 || url[1] !== '/') && /^\/[^\s"'<>]*$/u.test(url)) return url;
  if (/^https:\/\/[^\s"'<>]+$/i.test(url)) return url;
  return fail(`${label}: الرابط غير صالح.`);
}

/** URL slug: letters (any script), digits and dashes. */
export function slug(value: unknown, label = 'المعرّف'): string {
  const s = str(value, 120, true, label);
  if (!/^[\p{L}\p{N}][\p{L}\p{N}-]*$/u.test(s)) fail(`${label} يجب أن يحتوي حروفاً وأرقاماً وشرطات فقط.`);
  return s;
}

/** Normalises an Iraqi mobile number to 07XXXXXXXXX, or returns null. */
export function phone(value: unknown): string | null {
  let d = String(value ?? '').replace(/\D+/g, '');
  if (d.startsWith('00964')) d = d.slice(5);
  else if (d.startsWith('964')) d = d.slice(3);
  if (d.length === 10 && d[0] === '7') d = `0${d}`;
  return /^07\d{9}$/.test(d) ? d : null;
}
