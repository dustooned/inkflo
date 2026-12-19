import type { Studio } from '../app/studio';
import type { Book } from '../doc/model';
import { writeZip, type ZipFile } from '../engine/io/zip';
import { pageFontsReady } from '../render/fonts';
import type { Progress } from './exports';
import { browserDeflate, PdfDoc, PdfPage } from './pdf';
import { pageAltFor } from './publishkit';
import { pagesIn, type PageRange } from './printexport';
import { bookFileStem, pageFileStem } from './publication';
import { pagePsd, psdPlan } from './psd';

export type PublishingFormat = 'pdf' | 'package';

/** Preserve book order, original page numbers and each page's physical dimensions. */
export function publishingPlan(book: Book, range: PageRange, dpi: number) {
  const plan = psdPlan(book, range, 'art', dpi, bookFileStem(book));
  // a shared PDF is just the book's pages; "publishing" names the production package only
  const pages = `pages-${plan.pages[0] ?? 0}-${plan.pages.at(-1) ?? 0}`;
  return { ...plan, pdfFile: `${bookFileStem(book)}-${pages}.pdf`, packageFile: `${bookFileStem(book)}-publishing-${pages}.zip`,
    entries: pagesIn(book, range).map((page) => ({
      page: book.pages.indexOf(page) + 1, title: page.title ?? '',
      widthIn: page.widthIn, heightIn: page.heightIn,
      psd: 'pages/' + pageFileStem(page, book.pages.indexOf(page) + 1, bookFileStem(book)) + '.psd',
      balloons: page.balloons.map((letter) => letter.cap.text),
      textFrames: (page.texts ?? []).map((frame) => frame.text),
    })),
  };
}

/** A trim-size reader-order PDF, optionally packaged with the layered page originals. */
export async function exportPublishing(studio: Studio, range: PageRange, dpi: number, format: PublishingFormat, progress: Progress): Promise<Blob> {
  const book = studio.book!;
  if (!Number.isFinite(dpi) || dpi <= 0) throw new Error('Choose a positive resolution.');
  const plan = publishingPlan(book, range, dpi);
  if (!plan.pages.length) throw new Error('Choose at least one page.');
  if (plan.tooLarge) throw new Error('This page is too large for browser export. Choose a lower resolution.');
  const pdf = new PdfDoc(browserDeflate, book.title, book.author);
  const files: ZipFile[] = [];
  const writer = format === 'package' ? await import('ag-psd') : null;
  for (const [index, page] of pagesIn(book, range).entries()) {
    const entry = plan.entries[index]!;
    progress(`Preparing publishing page ${entry.page} (${index + 1} of ${plan.pages.length})…`);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await pageFontsReady(page);
    const art = studio.ensureArt(page);
    try {
      await studio.residency.pin(art);
      const psd = pagePsd(book, page, art, dpi, 'art');
      const image = await pdf.addImage(new Uint8ClampedArray(psd.imageData!.data), psd.width, psd.height);
      const w = page.widthIn * 72, h = page.heightIn * 72;
      pdf.addPage(new PdfPage(w, h).image(image, 0, 0, w, h, false, pageAltFor(page, entry.page)), { trim: [0, 0, w, h] });
      if (writer) files.push({ name: entry.psd, data: writer.writePsdUint8Array(psd) });
    } finally { studio.residency.unpin(art); }
  }
  progress('Writing publishing PDF…');
  const bytes = await pdf.build();
  if (format === 'pdf') return new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const encode = (value: string) => new TextEncoder().encode(value);
  files.push({ name: plan.pdfFile, data: bytes },
    { name: 'pages.json', data: encode(JSON.stringify({ title: book.title, dpi, units: 'inches', pages: plan.entries }, null, 2)) },
    { name: 'lettering.txt', data: encode(plan.entries.map((entry) => `PAGE ${entry.page}${entry.title ? ' — ' + entry.title : ''}\n\n${[...entry.balloons, ...entry.textFrames].join('\n\n')}`).join('\n\n\n')) },
    { name: 'README.txt', data: encode(`INKFLO PUBLISHING HANDOFF\n\n${book.title}\n${dpi} dpi, RGB, trim size, no bleed or crop marks.\nPages are in book order. No binding blanks or booklet imposition are added.\n\nPDF: one rendered image per page, for placement and appearance reference. It does not contain editable text or vector objects.\nPSDs: one layered document per page in pages/. Artwork layers remain separate; lettering, text frames, vector ink and screentones are pixels. Hidden artwork layers may be included.\nlettering.txt: original balloon and text-frame words for copying into new text frames. This is content, not styled or linked text.\npages.json: page order, physical sizes and PSD paths.\n\nInDesign: create a document at the listed page sizes and use File > Place for the PDF or PSDs. Show Import Options lets you select PDF pages or PSD layer visibility. Edit PSD artwork in an image editor and update the links in InDesign.\nAffinity: open the PDF for the multipage reference, or open individual PSDs for layered artwork editing. To assemble a publication, place the PSDs into a document with matching page sizes.\n\nKeep your .inkflo backup for editing the original script, lettering and panel cuts. For press delivery with bleed, use Export > Print it instead. Check masks and clipping in the receiving app before production.\n`) });
  return new Blob([writeZip(files) as BlobPart], { type: 'application/zip' });
}
