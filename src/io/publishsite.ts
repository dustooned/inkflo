import type { Studio } from '../app/studio';
import { sheetOf, type Book, type Page } from '../doc/model';
import { writeZip } from '../engine/io/zip';
import { printOf } from '../geom/printkinds';
import { lettersReady } from '../render/fonts';
import { renderPage } from '../render/page';
import { encodeImage, makeCanvas } from './canvasops';
import type { Progress } from './exports';
import { pagesIn, type PageRange } from './printexport';
import { buildKit, pageAlt, type KitPage, type ReaderMode } from './publishkit';
import { clampQuality, DEFAULT_QUALITY, formatInfo, type WebFormat } from './webformat';
import { webSize } from './webimage';

export interface SiteOptions {
  range: PageRange;
  mode: ReaderMode;
  /** Page image width in pixels. */
  width: number;
  format: WebFormat;
  quality: number;
}

/** Starting choices for a book: vertical comics scroll, everything else turns pages. */
export function siteDefaults(book: Book): SiteOptions {
  const vertical = printOf(book).binding === 'web';
  return { range: { from: 1, to: book.pages.length }, mode: vertical ? 'scroll' : 'pages', width: vertical ? 1080 : 1600, format: 'webp', quality: DEFAULT_QUALITY };
}

/** The website zip: finished pages through the shared renderer, plus the reader around them. */
export async function exportSite(studio: Studio, options: SiteOptions, progress: Progress): Promise<Blob> {
  const book = studio.book!;
  const pages = pagesIn(book, options.range);
  if (!pages.length) throw new Error('Choose at least one page.');
  const info = formatInfo(options.format);
  const render = async (page: Page): Promise<KitPage> => {
    const number = book.pages.indexOf(page) + 1;
    const size = webSize(page, options.width);
    if (size.tooLarge) throw new Error(`Page ${number} at ${size.width} × ${size.height} px is too large for the browser. Choose a smaller width.`);
    const art = studio.ensureArt(page);
    const canvas = makeCanvas(size.width, size.height);
    try {
      await studio.residency.pin(art);
      await lettersReady(page.balloons.map((l) => l.cap));
      const g = canvas.getContext('2d')!;
      if (!info.alpha) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, canvas.width, canvas.height); }
      renderPage(g, page, art, { scale: size.width / page.widthIn, printOnly: true, sheet: sheetOf(book) });
      const data = await encodeImage(canvas, info.mime, info.lossy ? clampQuality(options.quality) : undefined);
      return { data, ext: info.ext, width: size.width, height: size.height, alt: pageAlt(number, page.title, page.balloons.map((l) => l.cap.text)) };
    } finally {
      studio.residency.unpin(art);
      canvas.width = canvas.height = 0;
    }
  };
  const images: KitPage[] = [];
  for (const [i, page] of pages.entries()) {
    progress(`Preparing page ${book.pages.indexOf(page) + 1} · ${i + 1} of ${pages.length}`);
    images.push(await render(page));
  }
  const files = buildKit({
    title: book.title,
    author: book.author,
    publication: book.publication,
    mode: options.mode,
    direction: printOf(book).rtl ? 'rtl' : 'ltr',
    pages: images,
    support: book.web?.support,
  });
  return new Blob([writeZip(files) as BlobPart], { type: 'application/zip' });
}
