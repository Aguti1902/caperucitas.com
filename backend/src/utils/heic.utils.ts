/**
 * Fotos HEIC/HEIF (formato del iPhone): la mayoría de navegadores (Chrome, Android…)
 * no las muestran, así que se convierten a JPG al subirlas y, si ya estaban guardadas,
 * al servirlas por primera vez.
 */
type HeicConvert = (opts: { buffer: Buffer; format: 'JPEG' | 'PNG'; quality?: number }) => Promise<ArrayBuffer | Buffer>;

// Se carga solo la primera vez que hace falta (así no afecta al arranque del servidor)
let converter: HeicConvert | null = null;
function getConverter(): HeicConvert {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  if (!converter) converter = require('heic-convert') as HeicConvert;
  return converter;
}

// De una en una: convertir una foto grande usa bastante memoria
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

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
  const out = await oneAtATime(() => getConverter()({ buffer, format: 'JPEG', quality: 0.85 }));
  return { buffer: Buffer.from(out as ArrayBuffer), mimeType: 'image/jpeg', converted: true };
}
