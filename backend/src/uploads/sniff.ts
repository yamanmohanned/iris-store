/** File type detection from magic bytes (never from the file name or the client's MIME type). */
export type Family = 'image' | 'font' | 'video';
export interface Sniffed {
  ext: string;
  type: string;
  family: Family;
}

const ascii = (b: Buffer, from: number, to: number) => b.subarray(from, to).toString('latin1');

export function sniff(b: Buffer): Sniffed | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', type: 'image/jpeg', family: 'image' };
  if (b[0] === 0x89 && ascii(b, 1, 8) === 'PNG\r\n\x1a\n') return { ext: 'png', type: 'image/png', family: 'image' };
  if (ascii(b, 0, 4) === 'GIF8') return { ext: 'gif', type: 'image/gif', family: 'image' };
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return { ext: 'webp', type: 'image/webp', family: 'image' };
  if (ascii(b, 0, 4) === 'wOF2') return { ext: 'woff2', type: 'font/woff2', family: 'font' };
  if (ascii(b, 0, 4) === 'wOFF') return { ext: 'woff', type: 'font/woff', family: 'font' };
  if (ascii(b, 0, 4) === 'OTTO') return { ext: 'otf', type: 'font/otf', family: 'font' };
  if ((b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) || ascii(b, 0, 4) === 'true') return { ext: 'ttf', type: 'font/ttf', family: 'font' };
  if (ascii(b, 4, 8) === 'ftyp') return { ext: 'mp4', type: 'video/mp4', family: 'video' };
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { ext: 'webm', type: 'video/webm', family: 'video' };
  return null;
}

/**
 * Does this look like a real, decodable image header with non-zero dimensions? (PHP `getimagesize` equivalent.)
 * Rejects polyglot files whose first bytes match an image but whose structure does not.
 */
export function hasImageDimensions(b: Buffer, ext: string): boolean {
  const ok = (w: number, h: number) => w > 0 && h > 0;
  try {
    switch (ext) {
      case 'png':
        return ascii(b, 12, 16) === 'IHDR' && ok(b.readUInt32BE(16), b.readUInt32BE(20));
      case 'gif':
        return /^GIF8[79]a$/.test(ascii(b, 0, 6)) && ok(b.readUInt16LE(6), b.readUInt16LE(8));
      case 'jpg': {
        let pos = 2;
        while (pos + 4 < b.length) {
          if (b[pos] !== 0xff) return false;
          while (b[pos] === 0xff && pos < b.length) pos++;
          const marker = b[pos++];
          if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
          if (marker === 0xd9 || marker === 0xda) return false;
          const len = b.readUInt16BE(pos);
          if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
            return ok(b.readUInt16BE(pos + 5), b.readUInt16BE(pos + 3));
          }
          pos += len;
        }
        return false;
      }
      case 'webp': {
        const kind = ascii(b, 12, 16);
        if (kind === 'VP8X') return ok(1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3));
        if (kind === 'VP8L') return b[20] === 0x2f && ok(1 + (b.readUInt16LE(21) & 0x3fff), 1 + ((b.readUInt32LE(21) >> 14) & 0x3fff));
        if (kind === 'VP8 ') return b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a && ok(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
        return false;
      }
      default:
        return false;
    }
  } catch {
    return false;
  }
}
