export type UploadKind = 'image' | 'logo' | 'font' | 'video';
export type Family = 'image' | 'font' | 'video';

export const MB = 1024 * 1024;
export const LIMITS: Record<Family, number> = { image: 8 * MB, font: 5 * MB, video: 40 * MB };

export const WRONG_TYPE: Record<UploadKind, string> = {
  image: 'الملف ليس صورة مدعومة (JPG أو PNG أو WEBP).',
  logo: 'الشعار يجب أن يكون صورة PNG أو JPG أو WEBP.',
  font: 'ملف الخط غير مدعوم. استخدم WOFF2 أو WOFF أو TTF أو OTF.',
  video: 'الفيديو غير مدعوم. استخدم ملف MP4 أو WEBM.',
};

export const parseKind = (v: unknown): UploadKind => (v === 'logo' || v === 'font' || v === 'video' ? v : 'image');
export const familyOfKind = (kind: UploadKind): Family => (kind === 'logo' ? 'image' : kind);

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** يتعرّف على نوع الملف من توقيعه (magic bytes). */
export function sniff(data: Uint8Array): { ext: string; type: string; family: Family } | null {
  if (data.length < 12) return null;
  const b = data.subarray(0, 16);
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', type: 'image/jpeg', family: 'image' };
  if (b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') return { ext: 'png', type: 'image/png', family: 'image' };
  if (ascii(b, 0, 4) === 'GIF8') return { ext: 'gif', type: 'image/gif', family: 'image' };
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return { ext: 'webp', type: 'image/webp', family: 'image' };
  if (ascii(b, 0, 4) === 'wOF2') return { ext: 'woff2', type: 'font/woff2', family: 'font' };
  if (ascii(b, 0, 4) === 'wOFF') return { ext: 'woff', type: 'font/woff', family: 'font' };
  if (ascii(b, 0, 4) === 'OTTO') return { ext: 'otf', type: 'font/otf', family: 'font' };
  if ((b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) || ascii(b, 0, 4) === 'true')
    return { ext: 'ttf', type: 'font/ttf', family: 'font' };
  if (ascii(b, 4, 8) === 'ftyp') return { ext: 'mp4', type: 'video/mp4', family: 'video' };
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { ext: 'webm', type: 'video/webm', family: 'video' };
  return null;
}

/** المسارات المقبولة للتقديم من /uploads/. */
export const UPLOAD_KEY = /^\/(\d{4}\/\d{2}|fonts)\/[a-f0-9]{20}\.(jpg|png|webp|gif|mp4|webm|woff2|woff|ttf|otf)$/;
