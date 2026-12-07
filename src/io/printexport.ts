import type { Studio } from '../app/studio';
import { clipBaseOf, sheetOf, type Book, type LayerType, type Page } from '../doc/model';
import { bookFileStem, pageFileStem, publicationLabel } from './publication';
import type { PageArt } from '../draw/residency';
import { writeZip, type ZipFile } from '../engine/io/zip';
import { groupLabel } from '../geom/groups';
import { derivePanels } from '../geom/carve';
import { bookletSheets, checkCount, coverLayout, framePad, markOffsetIn, miniZineCells, printOrder, printOf, readerSpreads } from '../geom/printkinds';
import { pageFontsReady } from '../render/fonts';
import { drawLayerBitmap, renderPage } from '../render/page';
import { drawLayerAsTone } from '../render/tone';
import { encodePng, makeCanvas } from './canvasops';
import { withPages, type Progress } from './exports';
import { browserDeflate, PdfDoc, PdfPage, type PdfImage } from './pdf';
import { pageAltFor } from './publishkit';

/**
 * Print it (the guided path) and Export files (the artist path), EXPLORE-DESK-UI §12 and §15.
 * Everything renders through `renderPage` (rule 5); this file only arranges pages on sheets.
 */

const PT = 72;
/** Alt text for a book page in a PDF figure: its number, title, what the art shows and its lettering. */
const altOf = (book: Book, page: Page): string => pageAltFor(page, book.pages.indexOf(page) + 1);
const yieldToUi = () => new Promise((r) => setTimeout(r, 0));

export type Separation = 'all' | 'inks' | 'colours' | 'pencils' | 'lettering';
export const SEPARATION_LABEL: Record<Separation, string> = {
  all: 'Finished pages',
  inks: 'Inks only',
  colours: 'Colours only',
  pencils: 'Pencils only',
  lettering: 'Lettering only',
};

export interface PageRange {
  from: number;
  to: number;
}

export function pagesIn(book: Book, range?: PageRange): Page[] {
  if (!range) return book.pages;
  const a = Math.max(1, Math.min(range.from, range.to));
  const b = Math.min(book.pages.length, Math.max(range.from, range.to));
  return book.pages.slice(a - 1, b);
}

const ALL_OFF: Record<LayerType, boolean> = { pencil: false, ink: false, colour: false, tone: false, reference: false };

/**
 * One page at `dpi`, trim size, for a separation. `background` 'white' paints paper white under
 * separations; finished pages always have their own paper.
 */
export async function renderSeparation(page: Page, art: PageArt | null, dpi: number, book: Book, sep: Separation, background: 'white' | 'transparent' = 'white', borders = true): Promise<HTMLCanvasElement> {
  const c = makeCanvas(Math.round(page.widthIn * dpi), Math.round(page.heightIn * dpi));
  const g = c.getContext('2d')!;
  const sheet = sheetOf(book);
  if (sep === 'all' || sep === 'lettering') await pageFontsReady(page);
  if (sep === 'all') {
    renderPage(g, page, art, { scale: dpi, printOnly: true, sheet });
    return c;
  }
  const types = { ...ALL_OFF, ...(sep === 'inks' ? { ink: true } : sep === 'colours' ? { colour: true, tone: true } : sep === 'pencils' ? { pencil: true } : {}) };
  renderPage(g, page, art, {
    scale: dpi, types, printOnly: sep !== 'pencils', frame: false, frameInk: sep === 'inks' && borders,
    knockoutPanels: sep !== 'lettering', whiteBackground: background === 'white', balloons: sep === 'lettering', marks: false, sheet,
  });
  return c;
}

/** The page with bleed: the trim render centred, edge pixels stretched into the bleed. */
function withBleed(trim: HTMLCanvasElement, bleedPx: number): HTMLCanvasElement {
  if (bleedPx <= 0) return trim;
  const w = trim.width;
  const h = trim.height;
  const c = makeCanvas(w + bleedPx * 2, h + bleedPx * 2);
  const g = c.getContext('2d')!;
  const b = bleedPx;
  g.imageSmoothingEnabled = false;
  g.drawImage(trim, b, b);
  // edges, then corners (each a 1-pixel strip stretched)
  g.drawImage(trim, 0, 0, w, 1, b, 0, w, b);
  g.drawImage(trim, 0, h - 1, w, 1, b, h + b, w, b);
  g.drawImage(trim, 0, 0, 1, h, 0, b, b, h);
  g.drawImage(trim, w - 1, 0, 1, h, w + b, b, b, h);
  g.drawImage(trim, 0, 0, 1, 1, 0, 0, b, b);
  g.drawImage(trim, w - 1, 0, 1, 1, w + b, 0, b, b);
  g.drawImage(trim, 0, h - 1, 1, 1, 0, h + b, b, b);
  g.drawImage(trim, w - 1, h - 1, 1, 1, w + b, h + b, b, b);
  return c;
}

async function pdfImage(doc: PdfDoc, c: HTMLCanvasElement): Promise<PdfImage> {
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
  return doc.addImage(d, c.width, c.height);
}

function blankCanvas(page: Page, dpi: number): HTMLCanvasElement {
  const c = makeCanvas(Math.round(page.widthIn * dpi), Math.round(page.heightIn * dpi));
  const g = c.getContext('2d')!;
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

export type PrintMode = 'shop' | 'pod' | 'booklet' | 'minizine';
export type Paper = 'letter' | 'a4';
const PAPER: Record<Paper, { w: number; h: number; label: string }> = { letter: { w: 11, h: 8.5, label: 'Letter' }, a4: { w: 11.693, h: 8.268, label: 'A4' } };

export interface PrintOptions {
  mode: PrintMode;
  paper: Paper;
  marks: boolean;
  /** Pixels per inch for the page images (book dpi by default). */
  dpi?: number;
}

/** What a print export will contain, for the preview before exporting. */
export interface PrintPlan {
  order: (number | null)[];
  message: string;
  sheets?: number;
}

export function planPrint(book: Book, mode: PrintMode): PrintPlan {
  const spec = printOf(book);
  const n = book.pages.length;
  if (mode === 'minizine') {
    const order = Array.from({ length: 8 }, (_, i) => (i < n ? i : null));
    const message = n > 8 ? `A mini-zine holds 8 pages: pages 9–${n} are left out.` : n < 8 ? `${8 - n} blank page${8 - n === 1 ? '' : 's'} will fill the 8 spots.` : '';
    return { order, message, sheets: 1 };
  }
  const binding = mode === 'booklet' ? 'saddle' : spec.binding === 'web' ? 'none' : spec.binding;
  const order = printOrder(n, binding, spec.blanks);
  const check = checkCount(n, binding);
  return { order, message: check.message, sheets: mode === 'booklet' ? order.length / 4 : undefined };
}

/** The guided print PDFs. */
export async function exportPrintPdf(studio: Studio, opt: PrintOptions, progress: Progress = () => {}): Promise<Blob> {
  const book = studio.book!;
  const dpi = opt.dpi ?? book.dpi;
  const plan = planPrint(book, opt.mode);
  const doc = new PdfDoc(browserDeflate, book.title, book.author, publicationLabel(book.publication));
  return withPages(studio, async (artOf) => {
    const first = book.pages[0]!;
    const render = async (slot: number | null): Promise<HTMLCanvasElement> => {
      if (slot === null) return blankCanvas(first, dpi);
      const page = book.pages[slot]!;
      return renderSeparation(page, artOf(page), dpi, book, 'all');
    };

    if (opt.mode === 'shop' || opt.mode === 'pod') {
      for (const [i, slot] of plan.order.entries()) {
        progress(`Page ${i + 1} of ${plan.order.length}…`);
        await yieldToUi();
        const page = slot === null ? first : book.pages[slot]!;
        // an added blank follows the book, not the page it borrows its size from
        const spec = printOf(book, slot === null ? undefined : page);
        const bleedPx = Math.round(spec.bleed * dpi);
        const margin = framePad(spec, opt.mode === 'shop' && opt.marks);
        let canvas: HTMLCanvasElement;
        if (slot !== null && bleedPx && page.layout?.panelTransforms?.length) {
          const art = artOf(page);
          await pageFontsReady(page);
          canvas = makeCanvas(Math.round(page.widthIn * dpi) + bleedPx * 2, Math.round(page.heightIn * dpi) + bleedPx * 2);
          const g = canvas.getContext('2d')!;
          g.fillStyle = page.layout.gutterPaper ?? '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
          g.translate(bleedPx, bleedPx);
          renderPage(g, page, art, { scale: dpi, bleed: bleedPx / dpi, printOnly: true, sheet: sheetOf(book) });
        } else canvas = withBleed(await render(slot), bleedPx);
        const img = await pdfImage(doc, canvas);
        const tw = page.widthIn * PT;
        const th = page.heightIn * PT;
        const b = spec.bleed * PT;
        const m = margin * PT;
        const p = new PdfPage(tw + 2 * (b + m), th + 2 * (b + m));
        p.image(img, m, m, tw + 2 * b, th + 2 * b, false, slot === null ? undefined : altOf(book, page));
        if (margin) {
          p.cropMarks(m + b, m + b, tw, th, markOffsetIn(spec) * PT + 3);
          p.text(`${book.title} - ${slot === null ? 'blank' : `page ${slot + 1}`}`, m + b, 9, 6);
        }
        doc.addPage(p, { trim: [m + b, m + b, m + b + tw, m + b + th], bleed: [m, m, m + tw + 2 * b, m + th + 2 * b] });
      }
    } else if (opt.mode === 'booklet') {
      const paper = PAPER[opt.paper];
      const W = paper.w * PT;
      const H = paper.h * PT;
      const sheets = bookletSheets(plan.order.length);
      doc.addPage(instructions(book, opt, plan, W, H));
      const half = W / 2;
      const inset = 0.2 * PT;
      const place = async (p: PdfPage, slot: number | null, x0: number) => {
        const s = plan.order[slot ?? -1];
        const page = s === null || s === undefined ? first : book.pages[s]!;
        const img = await pdfImage(doc, await render(s ?? null));
        const k = Math.min((half - inset * 2) / (page.widthIn * PT), (H - inset * 2) / (page.heightIn * PT));
        const w = page.widthIn * PT * k;
        const h = page.heightIn * PT * k;
        // pages sit against the fold, so the spread reads as one
        const x = x0 === 0 ? half - w : half;
        p.image(img, x, (H - h) / 2, w, h, false, s === null || s === undefined ? undefined : altOf(book, page));
      };
      for (const [i, sh] of sheets.entries()) {
        progress(`Sheet ${i + 1} of ${sheets.length}…`);
        await yieldToUi();
        for (const side of [sh.front, sh.back]) {
          const p = new PdfPage(W, H);
          await place(p, side.left, 0);
          await place(p, side.right, 1);
          p.line(half, H - 10, half, H - 22, 0.25, 0.6).line(half, 10, half, 22, 0.25, 0.6);
          doc.addPage(p);
        }
      }
    } else {
      const paper = PAPER[opt.paper];
      const W = paper.w * PT;
      const H = paper.h * PT;
      const cw = W / 4;
      const ch = H / 2;
      progress('Laying out the mini-zine…');
      const p = new PdfPage(W, H);
      for (const cell of miniZineCells()) {
        const s = plan.order[cell.slot] ?? null;
        const page = s === null ? first : book.pages[s]!;
        const img = await pdfImage(doc, await render(s));
        const k = Math.min((cw - 8) / (page.widthIn * PT), (ch - 8) / (page.heightIn * PT));
        const w = page.widthIn * PT * k;
        const h = page.heightIn * PT * k;
        // PDF y is up: row 0 (top of the sheet) is the upper half
        const y0 = cell.row === 0 ? ch : 0;
        p.image(img, cell.col * cw + (cw - w) / 2, y0 + (ch - h) / 2, w, h, cell.rotated, s === null ? undefined : altOf(book, page));
      }
      for (let c = 1; c < 4; c++) p.line(c * cw, 0, c * cw, H, 0.4, 0.75, [4, 3]);
      p.line(0, ch, cw, ch, 0.4, 0.75, [4, 3]).line(3 * cw, ch, W, ch, 0.4, 0.75, [4, 3]);
      p.line(cw, ch, 3 * cw, ch, 0.8, 0); // the one cut
      doc.addPage(p);
      doc.addPage(zineInstructions(W, H));
    }
    progress('Writing the PDF…');
    return new Blob([(await doc.build()) as BlobPart], { type: 'application/pdf' });
  });
}

/** Keep the outer part of a bled canvas: drop `px` columns from the spine side. */
function dropSide(c: HTMLCanvasElement, side: 'left' | 'right', px: number): HTMLCanvasElement {
  if (px <= 0) return c;
  const out = makeCanvas(c.width - px, c.height);
  out.getContext('2d')!.drawImage(c, side === 'left' ? px : 0, 0, out.width, c.height, 0, 0, out.width, c.height);
  return out;
}

export interface CoverOptions {
  /** Spine width in inches (the printer's number; see spineWidth for an estimate). */
  spine: number;
  marks: boolean;
  dpi?: number;
}

/**
 * The flat cover for a perfect-bound or hardcover book: back cover, spine and front cover on one
 * PDF page. The first book page is the front cover and the last is the back cover. Art runs past
 * the trim by the bleed (and the wrap for a hardcover); the spine is paper with the title on it.
 */
export async function exportCoverPdf(studio: Studio, opt: CoverOptions, progress: Progress = () => {}): Promise<Blob> {
  const book = studio.book!;
  if (book.pages.length < 2) throw new Error('A cover needs at least two pages: the first is the front, the last is the back.');
  const spec = printOf(book);
  const dpi = opt.dpi ?? book.dpi;
  const front = book.pages[0]!;
  const back = book.pages[book.pages.length - 1]!;
  // one flat sheet has one bleed and one gap: the larger of the two covers'
  const ends = [printOf(book, front), printOf(book, back)];
  const bleed = Math.max(...ends.map((e) => e.bleed));
  const ditch = Math.max(...ends.map((e) => e.ditch));
  const lay = coverLayout(front.widthIn, front.heightIn, opt.spine, bleed, spec.binding, !!spec.rtl);
  const outerPx = Math.round(lay.outer * dpi);
  const doc = new PdfDoc(browserDeflate, book.title, book.author, publicationLabel(book.publication));
  return withPages(studio, async (artOf) => {
    const m = framePad({ ditch }, opt.marks) * PT;
    const o = lay.outer * PT;
    const pw = lay.pageW * PT;
    const ph = lay.trimH * PT;
    const p = new PdfPage(lay.trimW * PT + 2 * (o + m), ph + 2 * (o + m));
    const x0 = m + o;
    const frontIsRight = lay.frontX > lay.backX;
    for (const [label, page, isFront] of [['front', front, true], ['back', back, false]] as const) {
      progress(`Drawing the ${label} cover…`);
      await yieldToUi();
      await pageFontsReady(page);
      const right = isFront === frontIsRight;
      const canvas = dropSide(withBleed(await renderSeparation(page, artOf(page), dpi, book, 'all'), outerPx), right ? 'left' : 'right', outerPx);
      const img = await pdfImage(doc, canvas);
      p.image(img, right ? x0 + (lay.trimW - lay.pageW) * PT : m, m, pw + o, ph + 2 * o, false, pageAltFor(page, 0, isFront ? 'Front cover' : 'Back cover'));
    }
    const sx = x0 + pw;
    const sw = lay.spine * PT;
    if (sw >= 0.2 * PT) {
      const size = Math.min(14, sw * 0.55);
      const cx = sx + sw / 2 - size * 0.35;
      p.textDown(book.title, cx, m + o + ph - 0.4 * PT, size, true);
      if (book.author) p.textDown(book.author, cx, m + o + ph / 2 - 0.3 * PT, size * 0.8);
    }
    if (opt.marks) {
      // lay.outer is the bleed plus any hardcover wrap, so the gap sits outside both
      const off = markOffsetIn({ bleed: lay.outer, ditch }) * PT + 3;
      p.cropMarks(x0, m + o, lay.trimW * PT, ph, off);
      for (const x of [sx, sx + sw]) p.line(x, m + o + ph + 3, x, m + o + ph + 3 + 14, 0.25, 0.4, [2, 2]).line(x, m + o - 3, x, m + o - 3 - 14, 0.25, 0.4, [2, 2]);
      p.text(`${book.title} - cover, spine ${lay.spine} in${spec.binding === 'hardcover' ? ', hardcover wrap included' : ''}`, x0, 9, 6);
    }
    doc.addPage(p, { trim: [x0, m + o, x0 + lay.trimW * PT, m + o + ph], bleed: [m, m, m + lay.trimW * PT + 2 * o, m + ph + 2 * o] });
    progress('Writing the PDF…');
    return new Blob([(await doc.build()) as BlobPart], { type: 'application/pdf' });
  });
}

function instructions(book: Book, opt: PrintOptions, plan: PrintPlan, W: number, H: number): PdfPage {
  const p = new PdfPage(W, H);
  const paper = PAPER[opt.paper].label;
  let y = H - 64;
  const line = (s: string, size = 11, bold = false, gap = 18) => {
    p.text(s, 54, y, size, bold);
    y -= gap;
  };
  line(`How to print "${book.title}" as a booklet`, 18, true, 30);
  line(`1. This first page is just instructions. Print pages 2-${1 + (plan.sheets ?? 0) * 2} only.`);
  line(`2. Paper: ${paper}, landscape. Print on both sides (duplex), "flip on short edge".`);
  line('3. Scale: "Actual size" (or 100%), not "Fit to page".');
  line('4. No duplex printer? Print the odd pages, put the stack back in, then print the even pages.', 11, false, 18);
  line('   Try one sheet first to check which way round your printer feeds paper.', 11, false, 26);
  line(`5. Stack the ${plan.sheets} sheet${plan.sheets === 1 ? '' : 's'} in order, fold in half, and staple along the fold.`, 11, false, 30);
  if (plan.message) line(plan.message, 11, true, 26);
  line(`Pages in order: ${plan.order.map((s) => (s === null ? 'blank' : String(s + 1))).join(', ')}`, 9, false, 16);
  line('Made with inkflo.', 9);
  return p;
}

function zineInstructions(W: number, H: number): PdfPage {
  const p = new PdfPage(W, H);
  let y = H - 64;
  const line = (s: string, size = 11, bold = false) => {
    p.text(s, 54, y, size, bold);
    y -= size + 9;
  };
  line('How to fold the mini-zine', 18, true);
  line('1. Print page 1 only, one side, "Actual size". Dashed lines are folds; the solid line is the one cut.');
  line('2. Fold in half the long way (picture up), then unfold. Fold in half the short way, then in quarters.');
  line('3. Unfold, and cut along the solid line in the middle (only between the two inner folds).');
  line('4. Fold the long way again, push the ends together so the cut opens into a diamond, and flatten.');
  line('5. Wrap the pages around so page 1 (the cover) is on the front.');
  line('Made with inkflo.', 9);
  return p;
}

// ---------------------------------------------------------------------------------------------
// Export files

export type ImageFormat = 'png' | 'jpg' | 'webp';
const MIME: Record<ImageFormat, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

async function encode(c: HTMLCanvasElement, f: ImageFormat): Promise<Uint8Array> {
  if (f === 'png') return encodePng(c);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, MIME[f], 0.92));
  if (!blob) throw new Error(`This browser can't write ${f.toUpperCase()}.`);
  return new Uint8Array(await blob.arrayBuffer());
}

/** Grey: luminance, alpha kept. Hard black: lines become pure black or white (no grey). */
export function tone(c: HTMLCanvasElement, mode: 'colour' | 'grey' | 'hard'): void {
  if (mode === 'colour') return;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
    if (mode === 'grey') d[i] = d[i + 1] = d[i + 2] = y;
    else {
      // over white: dark enough → solid black, else nothing
      const over = 255 - ((255 - y) * d[i + 3]!) / 255;
      const ink = over < 128;
      d[i] = d[i + 1] = d[i + 2] = 0;
      d[i + 3] = ink ? 255 : 0;
    }
  }
  g.putImageData(img, 0, 0);
}

export interface FilesOptions {
  format: ImageFormat;
  seps: Separation[];
  background: 'white' | 'transparent';
  colour: 'colour' | 'grey' | 'hard';
  borders: boolean;
  range?: PageRange;
  dpi?: number;
}

/** Individually named page images per separation in a zip. */
export async function exportPageFiles(studio: Studio, opt: FilesOptions, progress: Progress = () => {}): Promise<Blob> {
  const book = studio.book!;
  const dpi = opt.dpi ?? book.dpi;
  const pages = pagesIn(book, opt.range);
  const files: ZipFile[] = [];
  const bg = opt.format === 'jpg' ? 'white' : opt.background;
  const stem = bookFileStem(book);
  await withPages(studio, async (artOf) => {
    for (const page of pages) {
      const n = book.pages.indexOf(page) + 1;
      for (const sep of opt.seps) {
        progress(`${SEPARATION_LABEL[sep]}: page ${n}…`);
        await yieldToUi();
        const c = await renderSeparation(page, artOf(page), dpi, book, sep, bg, opt.borders);
        tone(c, sep === 'inks' || sep === 'pencils' ? opt.colour : opt.colour === 'hard' ? 'grey' : opt.colour);
        const folder = opt.seps.length > 1 ? `${sep}/` : '';
        const suffix = sep === 'all' ? '' : `-${sep}`;
        files.push({ name: `${folder}${pageFileStem(page, n, stem)}${suffix}.${opt.format}`, data: await encode(c, opt.format) });
      }
    }
  });
  return new Blob([writeZip(files) as BlobPart], { type: 'application/zip' });
}

const safe = (s: string) => s.replace(/[^A-Za-z0-9 _.-]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'layer';

/** Every layer separately: transparent and page-sized, so they stack. */
export async function exportLayerFiles(studio: Studio, range?: PageRange, progress: Progress = () => {}): Promise<Blob> {
  const book = studio.book!;
  const files: ZipFile[] = [];
  await withPages(studio, async (artOf) => {
    for (const page of pagesIn(book, range)) {
      const n = book.pages.indexOf(page) + 1;
      const art = artOf(page);
      const panels = derivePanels(page);
      const dir = pageFileStem(page, n, bookFileStem(book));
      // bottom of the stack first, so names sort in stacking order
      const groups = [...page.groups].reverse();
      for (const [gi, group] of groups.entries()) {
        const gdir = `${String(gi + 1).padStart(2, '0')}-${safe(groupLabel(page, panels, group))}`;
        const layers = [...group.layers].reverse();
        for (const [li, layer] of layers.entries()) {
          const c = art.planes[layer.id];
          if (!c || !c.width) continue;
          progress(`Page ${n}: ${layer.name}…`);
          await yieldToUi();
          const base = layer.clipBelow ? clipBaseOf(group.layers, group.layers.indexOf(layer)) : null;
          const baseArt = base ? art.planes[base.id] : null;
          // a clipped layer is kept to where the layer below has paint, so the file stacks as the page looks
          const placed = layer.image || layer.asTone || base ? makeCanvas(art.width, art.height) : c;
          // a layer shown as tone exports as its dots, crisp at the book's resolution
          if (layer.asTone) {
            const pg = placed.getContext('2d')!;
            if (!drawLayerAsTone(pg, layer, c, String(art.revs[layer.id] ?? 0), art.width, art.height, book.dpi, layer.image, undefined, drawLayerBitmap)) drawLayerBitmap(pg, c, art.width, art.height, book.dpi, layer.image);
          } else if (layer.image) drawLayerBitmap(placed.getContext('2d')!, c, art.width, art.height, book.dpi, layer.image);
          else if (base) placed.getContext('2d')!.drawImage(c, 0, 0);
          if (base) {
            const pg = placed.getContext('2d')!;
            if (baseArt?.width) {
              pg.globalCompositeOperation = 'destination-in';
              drawLayerBitmap(pg, baseArt, art.width, art.height, book.dpi, base.image);
              pg.globalCompositeOperation = 'source-over';
            } else pg.clearRect(0, 0, placed.width, placed.height);
          }
          files.push({ name: `${dir}/${gdir}/${String(li + 1).padStart(2, '0')}-${safe(layer.name)}.png`, data: await encodePng(placed) });
        }
      }
      if (page.balloons.length) {
        const c = await renderSeparation(page, art, book.dpi, book, 'lettering', 'transparent');
        files.push({ name: `${dir}/99-lettering.png`, data: await encodePng(c) });
      }
    }
  });
  if (!files.length) throw new Error('No drawn layers in those pages yet.');
  return new Blob([writeZip(files) as BlobPart], { type: 'application/zip' });
}

/** Reader spreads as a PDF (two pages side by side, cover alone), for proofing on screen. */
export async function exportSpreadsPdf(studio: Studio, progress: Progress = () => {}): Promise<Blob> {
  const book = studio.book!;
  const spec = printOf(book);
  const doc = new PdfDoc(browserDeflate, book.title, book.author, publicationLabel(book.publication));
  const dpi = Math.min(book.dpi, 150);
  return withPages(studio, async (artOf) => {
    const first = book.pages[0]!;
    const w = first.widthIn * PT;
    const h = first.heightIn * PT;
    for (const [i, pair] of readerSpreads(book.pages.length, spec.rtl).entries()) {
      progress(`Spread ${i + 1}…`);
      await yieldToUi();
      const p = new PdfPage(w * 2, h);
      for (const [side, slot] of pair.entries()) {
        if (slot === null) continue;
        const page = book.pages[slot]!;
        const img = await pdfImage(doc, await renderSeparation(page, artOf(page), dpi, book, 'all'));
        p.image(img, side * w, 0, w, h, false, altOf(book, page));
      }
      doc.addPage(p);
    }
    return new Blob([(await doc.build()) as BlobPart], { type: 'application/pdf' });
  });
}
