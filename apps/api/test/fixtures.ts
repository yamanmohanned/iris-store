/** ملفات صغيرة بتواقيع حقيقية. */
export const PNG = Uint8Array.from(
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'),
);
export const MP4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);
export const WOFF2 = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

export const fileForm = (bytes: Uint8Array, name = 'f.bin'): FormData => {
  const form = new FormData();
  form.append('file', new Blob([bytes as unknown as ArrayBuffer]), name);
  return form;
};

export const big = (head: Uint8Array, size: number): Uint8Array => {
  const out = new Uint8Array(size);
  out.set(head);
  return out;
};
