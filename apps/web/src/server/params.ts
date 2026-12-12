import 'server-only';

/** جزء المسار كما وصل (قد يكون عربياً مرمّزاً). */
export function decodeSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
