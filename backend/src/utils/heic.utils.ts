/**
 * Fotos HEIC/HEIF (formato del iPhone): la mayoría de navegadores (Chrome, Android…)
 * no las muestran, así que se convierten a JPG al subirlas y, si ya estaban guardadas,
 * al servirlas por primera vez.
 */
// eslint-disable-next-line @typescript-eslint/no-var-requires
const heicConvert: (opts: { buffer: Buffer; format: 'JPEG' | 'PNG'; quality?: number }) => Promise<ArrayBuffer | Buffer> = require('heic-convert');

const HEIC_BRANDS = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'];

export function isHeic(buffer: Buffer | null | undefined, mimeType?: string | null): boolean {
  const mime = String(mimeType || '').toLowerCase();
  if (mime.includes('heic') || mime.includes('heif')) return true;
  if (!buffer || buffer.length < 12) return false;
  if (buffer.toString('ascii', 4, 8) !== 'ftyp') return false;
  return HEIC_BRANDS.includes(buffer.toString('ascii', 8, 12));
}

/** Devuelve la foto en JPG si era HEIC; si no, la deja igual. */
export async function toBrowserFriendlyImage(
  buffer: Buffer,
  mimeType?: string | null
): Promise<{ buffer: Buffer; mimeType: string; converted: boolean }> {
  if (!isHeic(buffer, mimeType)) return { buffer, mimeType: mimeType || 'image/jpeg', converted: false };
  const out = await heicConvert({ buffer, format: 'JPEG', quality: 0.85 });
  return { buffer: Buffer.from(out as ArrayBuffer), mimeType: 'image/jpeg', converted: true };
}
