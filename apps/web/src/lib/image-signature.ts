/** True when the bytes start with the signature of the declared PNG, JPEG or WebP type. */
export function imageMatchesType(bytes: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mimeType === 'image/webp') return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  return false;
}

/** Pixel size read from the file's own header, or null when it cannot be read. */
export function imageSize(bytes: Buffer, mimeType: string): { width: number; height: number } | null {
  try {
    if (mimeType === 'image/png' && bytes.length >= 24) return positive(bytes.readUInt32BE(16), bytes.readUInt32BE(20));
    if (mimeType === 'image/jpeg') {
      for (let at = 2; at + 9 < bytes.length;) {
        if (bytes[at] !== 0xff) { at += 1; continue; }
        const marker = bytes[at + 1];
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return positive(bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5));
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; }
        at += 2 + bytes.readUInt16BE(at + 2);
      }
      return null;
    }
    if (mimeType === 'image/webp' && bytes.length >= 30) {
      const chunk = bytes.toString('ascii', 12, 16);
      if (chunk === 'VP8 ') return positive(bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff);
      if (chunk === 'VP8L') { const bits = bytes.readUInt32LE(21); return positive((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1); }
      if (chunk === 'VP8X') return positive(bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1);
    }
  } catch { /* a truncated header has no size */ }
  return null;
}
const positive = (width: number, height: number) => width > 0 && height > 0 ? { width, height } : null;
