export const MAX_IMPORT_PAGES = 200;
export const MAX_IMPORT_BYTES = 192 * 1024 * 1024;
export const MAX_SOURCE_PIXELS = 64_000_000;
export interface ImportInfo { width: number; height: number; dpi?: number; vector?: boolean; physical?: { width: number; height: number } }
export interface ImportOptions {
  dpi: number;
  sourceDpi: number;
  size: 'source' | 'book';
  bookWidth: number;
  bookHeight: number;
  fit: 'contain' | 'cover';
  layers: boolean;
  reduce: boolean;
}

/** One-based UI selection, preserving explicit order and removing duplicates. */
export function importSelection(text: string, count: number): number[] {
  if (!text.trim()) return [];
  const out = new Set<number>();
  for (const item of text.split(',')) {
    const match = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(item);
    if (!match) throw new Error('Use page numbers and ranges, for example 1–3, 7 (type a hyphen for a range).');
    const a = Number(match[1]), b = Number(match[2] ?? match[1]);
    if (a < 1 || b < a || b > count) throw new Error(`Choose page numbers from 1 to ${count}, with each range in increasing order.`);
    if (b - a + 1 > MAX_IMPORT_PAGES) throw new Error(`Import up to ${MAX_IMPORT_PAGES} pages at a time.`);
    for (let n = a; n <= b; n++) out.add(n - 1);
    if (out.size > MAX_IMPORT_PAGES) throw new Error(`Import up to ${MAX_IMPORT_PAGES} pages at a time.`);
  }
  return [...out];
}

export function importGeometry(info: ImportInfo, options: ImportOptions) {
  if (![info.width, info.height, options.dpi, options.sourceDpi, options.bookWidth, options.bookHeight].every((n) => Number.isFinite(n) && n > 0)) throw new Error('Page size and resolution must be positive numbers.');
  const naturalW = info.physical?.width ?? info.width / (info.dpi ?? options.sourceDpi);
  const naturalH = info.physical?.height ?? info.height / (info.dpi ?? options.sourceDpi);
  const width = options.size === 'source' ? naturalW : options.bookWidth;
  const height = options.size === 'source' ? naturalH : options.bookHeight;
  if (![width, height].every((n) => n > 0 && n <= 100)) throw new Error('Choose a page size up to 100 inches on each side. Check the source image DPI.');
  const factor = options.fit === 'cover' ? Math.max(width / naturalW, height / naturalH) : Math.min(width / naturalW, height / naturalH);
  const artWidth = naturalW * factor, artHeight = naturalH * factor;
  const pixels = info.vector ? artWidth * options.dpi / info.width : Math.min(1, artWidth * options.dpi / info.width);
  const requestedW = Math.max(1, Math.round(info.width * pixels)), requestedH = Math.max(1, Math.round(info.height * pixels));
  const reduction = Math.min(1, 8192 / Math.max(requestedW, requestedH), Math.sqrt(16_000_000 / (requestedW * requestedH)));
  return { width, height, artWidth, artHeight, x: (width - artWidth) / 2, y: (height - artHeight) / 2,
    requestedW, requestedH, rasterWidth: Math.max(1, Math.floor(requestedW * reduction)), rasterHeight: Math.max(1, Math.floor(requestedH * reduction)), reduced: reduction < 1 };
}

export function importKind(name: string): 'pdf' | 'psd' | 'image' {
  if (/\.pdf$/i.test(name)) return 'pdf';
  if (/\.psd$/i.test(name)) return 'psd';
  if (/\.(png|jpe?g|webp)$/i.test(name)) return 'image';
  if (/\.procreate$/i.test(name)) throw new Error('For Procreate artwork, export a PSD to keep supported layers, or PNG for a flattened page. Native .procreate documents are not supported yet.');
  if (/\.(ps|eps)$/i.test(name)) throw new Error('PostScript/EPS is not supported. Save or convert it to PDF first.');
  throw new Error('Choose PDF, PSD, PNG, JPEG or WebP files.');
}
