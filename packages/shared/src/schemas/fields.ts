import { z } from 'zod';
import { DomainError, fail } from '../errors.js';

/**
 * أدوات التنظيف المشتركة بين الخادم والواجهة. المدخل متسامح (أي نوع) والمخرج منظّف بنوع واضح،
 * والرسائل عربية جاهزة للعرض. الوصف المرفق (meta) يظهر في توثيق Swagger.
 */

// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

export function str(value: unknown, max: number, required = false, label = 'الحقل'): string {
  const raw = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const v = raw.replace(CONTROL, '').trim();
  if (required && v === '') fail(`${label} مطلوب.`);
  if ([...v].length > max) fail(`${label} أطول من المسموح (${max} حرفاً).`);
  return v;
}

export function int(value: unknown, min: number, max: number, label = 'الرقم'): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) fail(`${label} يجب أن يكون رقماً.`);
  const r = Math.round(n);
  if (r < min || r > max) fail(`${label} خارج النطاق المسموح.`);
  return r;
}

/** رابط صورة أو ملف: مسار داخلي يبدأ بـ / أو رابط https. */
export function mediaUrl(value: unknown, label = 'رابط الصورة'): string {
  const url = str(value, 500, false, label);
  if (url === '') return '';
  // «/\evil.com» يعامله المتصفح كـ //evil.com، فلا شرطة مائلة عكسية إطلاقاً
  if (url.includes('..') || url.includes('\\')) fail(`${label}: الرابط غير صالح.`);
  // مسار داخلي: بلا مسافات أو علامات تنصيص أو أقواس زاوية (نفس قيود روابط https أدناه)
  if (url[0] === '/' && url[1] !== '/' && /^\/[^\s"'<>]*$/u.test(url)) return url;
  if (/^https:\/\/[^\s"'<>]+$/i.test(url)) return url;
  return fail(`${label}: الرابط غير صالح.`);
}

export function slug(value: unknown, label = 'المعرّف'): string {
  const s = str(value, 120, true, label);
  if (!/^[\p{L}\p{N}][\p{L}\p{N}-]*$/u.test(s)) fail(`${label} يجب أن يحتوي حروفاً وأرقاماً وشرطات فقط.`);
  return s;
}

export const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const asRecord = (v: unknown): Record<string, unknown> => (isRecord(v) ? v : {});

/** حقل موثّق يقبل أي مدخل؛ التحقق الفعلي في دالة التنظيف. */
export const doc = (json: Record<string, unknown>) => z.unknown().optional().meta(json);
export const textDoc = (maxLength: number) => doc({ type: 'string', maxLength });
export const intDoc = (minimum: number, maximum: number) => doc({ type: 'integer', minimum, maximum });
export const boolDoc = () => doc({ type: 'boolean' });
export const arrayDoc = (items: Record<string, unknown>, maxItems?: number) =>
  doc({ type: 'array', items, ...(maxItems ? { maxItems } : {}) });
export const objectDoc = () => doc({ type: 'object' });

/** يبني مخطط Zod من شكل موثّق ودالة تنظيف؛ أي DomainError يصبح خطأ تحقق برسالته. */
export function cleaned<Shape extends z.ZodRawShape, Out>(shape: Shape, clean: (raw: Record<string, unknown>) => Out) {
  return z.looseObject(shape).transform((raw, ctx): Out => {
    try {
      return clean(raw as Record<string, unknown>);
    } catch (e) {
      if (!(e instanceof DomainError)) throw e;
      ctx.addIssue({ code: 'custom', message: e.message, params: { status: e.status } });
      return z.NEVER;
    }
  });
}
