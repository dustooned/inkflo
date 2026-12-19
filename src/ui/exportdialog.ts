import { askToReduce } from './reducechoice';
import type { Studio } from '../app/studio';
import { derivePanels } from '../geom/carve';
import { openTextFrame, printChecks } from './printchecks';
import { textFontsReady } from '../render/fonts';
import { checkCount, kindById, miniZineCells, printOf, spineWidth } from '../geom/printkinds';
import { exportCbz, exportMotionComic, exportPageArtwork, exportPanelArtwork } from '../io/exports';
import { exportCoverPdf, exportLayerFiles, exportPageFiles, exportPrintPdf, exportSpreadsPdf, planPrint, renderSeparation, SEPARATION_LABEL, tone, type FilesOptions, type Paper, type PrintMode, type Separation } from '../io/printexport';
import { exportPsd, psdPlan, type PsdMode } from '../io/psd';
import { DEFAULT_SCROLL_GAP, exportScroll, exportScrollPng, scrollEstimate, scrollPreview, type BreakArt, type ScrollOptions } from '../io/scroll';
import { clampQuality, clampSlice, clampWidth, DEFAULT_QUALITY, formatBytes, formatInfo, SCROLL_SETUPS, SCROLL_SLICE_RANGE, SCROLL_WIDTH_RANGE, setupMatching, WEB_FORMATS, type WebFormat } from '../io/webformat';
import { IMAGE_ACCEPT, prepareAsset } from '../io/bookassets';
import { exportWebImage, WEB_WIDTH, webSize } from '../io/webimage';
import { exportSite, siteDefaults } from '../io/publishsite';
import { checkSupportUrl, MAX_SUPPORT_LABEL, SUPPORT_NAMES } from '../doc/support';
import { SUPPORT_KINDS, type SupportKind } from '../doc/model';
import { exportGamePackage, type DialogueFormat } from '../io/gameexport';
import { loadMarks, markKeys } from '../render/marks';
import { DEFAULT_MOTION, type MotionOptions } from '../io/to2dope';
import { MOTION_TEMPLATES, templateById, type MotionTemplateId } from '../io/motionplan';
import { exportTwoInks, inkMix, twoInkProof, type InkPair } from '../io/twoink';
import { download, h, seg } from './dom';
import { openModal } from './modal';
import { exportArt } from './exportart';
import { DESTINATIONS, destinationById, destinationFits, exportChecklist, nextSteps, type DestinationId, type EasyExport } from './exportdestinations';
import { bookFileStem, pageFileStem } from '../io/publication';
import { exportPublishing, publishingPlan, type PublishingFormat } from '../io/publishingexport';

type Tab = 'print' | 'files' | 'apps' | 'scroll' | 'web' | 'publishing';
type ExportMode = 'easy' | 'advanced';
/** The Easy export cards: name, then what it is for, in a student's words. */
const EASY_EXPORTS: { id: EasyExport; title: string; hint: string }[] = [
  { id: 'pdf', title: 'PDF', hint: 'Share the whole book' },
  { id: 'image', title: 'Image', hint: 'Post or send one page' },
  { id: 'print', title: 'Print', hint: 'Print shop, booklet or zine' },
  { id: 'drawing', title: 'Layered PSD', hint: 'Keep drawing in another app' },
  { id: 'publishing', title: 'Publishing ZIP', hint: 'For InDesign or Affinity' },
  { id: 'scroll', title: 'Vertical comic', hint: 'Images for Webtoon-style scrolling' },
  { id: 'website', title: 'Website', hint: 'A reader you can host' },
  { id: 'cbz', title: 'Comic archive', hint: 'For comic reader apps' },
  { id: 'backup', title: 'Inkflo book', hint: 'Editable backup to keep' },
];

/** The four cards shown first, by the shape of the book's pages; the rest wait under More. */
export function primaryExports(pageW: number, pageH: number): EasyExport[] {
  if (pageH / pageW >= 2) return ['scroll', 'website', 'image', 'backup'];
  if (pageW > pageH) return ['image', 'pdf', 'website', 'backup'];
  return ['pdf', 'print', 'image', 'backup'];
}
type FilesGroup = 'share' | 'production' | 'apps' | 'backup';
const FILES_NOTE: Record<FilesGroup, string> = {
  share: 'For readers: a web image, a comic-reader file, or spreads to proof.',
  production: 'For your team: page images and separations, every layer apart, two-ink plates.',
  apps: 'For other tools: a 2Dope motion comic or a game engine package.',
  backup: 'The whole editable book, to keep or move to another device.',
};

const PRINT_MODES: { id: PrintMode; title: string; body: string }[] = [
  { id: 'shop', title: 'Print shop', body: 'A PDF of single pages with bleed and crop marks, trim and bleed boxes set. Blank pages are added if the binding needs them.' },
  { id: 'pod', title: 'Print-on-demand', body: 'An interior PDF: single pages with bleed, no marks (what KDP, IngramSpark and Lulu ask for).' },
  { id: 'booklet', title: 'Home printer booklet', body: 'Pages already in booklet order on Letter or A4, two to a side. Print double-sided, fold, staple. Comes with an instruction page.' },
  { id: 'minizine', title: 'Mini-zine (one sheet)', body: 'All 8 pages on one sheet with fold and cut lines, and how to fold it.' },
];

export interface ExportOpen {
  /** 1-based page the desk has open; the PSD range starts there. */
  page?: number;
}

/** Easy exports share the same settings and exporters as the full Advanced controls. */
export function openExport(studio: Studio, start: Tab = 'files', open: ExportOpen = {}): void {
  const book = studio.book;
  if (!book) return;
  const name = bookFileStem(book);
  const progress = h('div', { class: 'progress', role: 'status', 'aria-live': 'polite' });
  let exporting = false;
  const disabledBeforeExport = new Map<HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, boolean>();
  const busy = (on: boolean) => {
    exporting = on;
    if (on) {
      body.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('button, input, select, textarea').forEach((control) => {
        disabledBeforeExport.set(control, control.disabled); control.disabled = true;
      });
    } else {
      disabledBeforeExport.forEach((disabled, control) => (control.disabled = disabled));
      disabledBeforeExport.clear();
    }
  };
  let tab: Tab = start;
  let mode: ExportMode = (() => { try { return localStorage.getItem('inkflo:export-mode') === 'advanced' ? 'advanced' : 'easy'; } catch { return 'easy'; } })();
  let easyExport: EasyExport = start === 'apps' ? 'drawing' : start === 'print' ? 'print' : start === 'scroll' ? 'scroll' : start === 'web' ? 'website' : start === 'publishing' ? 'publishing' : 'pdf';
  // where the export is going (remembered per book), and the finished file once there is one
  const destKey = 'inkflo:export-dest:' + book.id;
  let destination: DestinationId = (() => { try { return destinationById(localStorage.getItem(destKey) ?? 'none').id; } catch { return 'none'; } })();
  let ready: { file: string; size: number; kind: EasyExport; dest: DestinationId; print: PrintMode } | null = null;
  let filesGroup: FilesGroup = (() => { try { const g = localStorage.getItem('inkflo:export-group'); return g === 'production' || g === 'apps' || g === 'backup' ? g : 'share'; } catch { return 'share'; } })();

  const run = async (label: string, make: () => Promise<Blob>, file: string, note?: () => string, done?: (blob: Blob) => void) => {
    if (exporting) return;
    busy(true);
    progress.textContent = `${label}…`;
    let finished: Blob | null = null;
    try {
      await studio.saver.flush();
      await loadMarks(markKeys(book), (k) => studio.store.getAsset(k));
      const t0 = performance.now();
      const blob = await make();
      download(blob, file);
      progress.textContent = `${label}: ${(blob.size / 1024 / 1024).toFixed(1)} MB in ${((performance.now() - t0) / 1000).toFixed(1)} s. Saved to your downloads as ${file}.${note?.() ? ' ' + note() : ''}`;
      finished = blob;
    } catch (e) {
      progress.textContent = `${label} failed: ${e instanceof Error ? e.message : String(e)}`;
    } finally {
      busy(false);
    }
    // after busy(false): the Ready screen's controls must be built enabled
    if (finished) done?.(finished);
  };
  const btn = (label: string, onclick: () => void, primary = false) => {
    const b = h('button', { class: `btn${primary ? ' primary' : ''}`, type: 'button', disabled: exporting, onclick }, label);
    return b;
  };
  const select = <T extends string | number>(label: string, options: [T, string][], value: T, set: (v: T) => void) => {
    const s = h('select', { 'aria-label': label }, options.map(([v, l]) => h('option', { value: String(v), selected: v === value }, l)));
    s.addEventListener('change', () => set((typeof value === 'number' ? Number(s.value) : s.value) as T));
    return h('label', { class: 'field' }, label, s);
  };
  const check = (label: string, value: boolean, set: (v: boolean) => void) => {
    const c = h('input', { type: 'checkbox', checked: value });
    c.addEventListener('change', () => set(c.checked));
    return h('label', { class: 'mini' }, c, label);
  };

  /** A small render of a page as an export will draw it (the same renderer, at preview size). */
  async function thumb(pageIndex: number, sep: Separation, opts: { background?: 'white' | 'transparent'; colour?: 'colour' | 'grey' | 'hard'; borders?: boolean; art?: boolean } = {}): Promise<HTMLCanvasElement> {
    const page = book!.pages[pageIndex]!;
    const art = opts.art === false ? null : studio.ensureArt(page);
    try {
      if (art) await studio.residency.pin(art);
      const c = await renderSeparation(page, art, 110 / page.widthIn, book!, sep, opts.background ?? 'white', opts.borders ?? true);
      if (opts.colour && sep !== 'all' || opts.colour === 'grey') tone(c, opts.colour ?? 'colour');
      c.classList.add('export-thumb');
      return c;
    } finally { if (art) studio.residency.unpin(art); }
  }

  // ---- Print it

  const pr: { mode: PrintMode; paper: Paper; marks: boolean; dpi: number } = {
    mode: printOf(book).kind === 'mini-zine' ? 'minizine' : 'shop', paper: 'letter', marks: true, dpi: book.dpi,
  };
  const cover = { spine: null as number | null };
  function printTab(): HTMLElement {
    const spec = printOf(book!);
    const kind = kindById(spec.kind);
    const plan = planPrint(book!, pr.mode);
    const own = book!.pages.filter((p) => p.print).length;
    const ownNote = own ? ` ${own} page${own === 1 ? ' has its' : 's have their'} own print settings.` : '';
    const issues = book!.pages.flatMap((p, i) => {
      const warnings = printChecks(book!, p)
        .filter((c) => c.level === 'warn' && !/No ink/.test(c.text));
      return warnings.length ? [{ page: p, number: i + 1, warnings }] : [];
    });
    const cards = h('div', { class: 'modes', role: 'radiogroup', 'aria-label': 'How it is printed' },
      PRINT_MODES.map((m) => h('button', { type: 'button', role: 'radio', class: 'option modecard', 'aria-checked': String(m.id === pr.mode), onclick: () => { pr.mode = m.id; render(); } },
        h('div', {}, h('b', {}, m.title), h('p', {}, m.body)))));
    const settings = h('div', { class: 'xd-row-wrap-end' });
    if (pr.mode === 'booklet' || pr.mode === 'minizine') settings.append(select('Paper', [['letter', 'Letter'], ['a4', 'A4']], pr.paper, (v) => (pr.paper = v)));
    if (pr.mode === 'shop') settings.append(check('Crop marks', pr.marks, (v) => (pr.marks = v)));
    const dpiChoices = [...new Set([book!.dpi, 300, 600])].sort((a, b) => a - b);
    settings.append(select('Resolution', dpiChoices.map((n): [number, string] => [n, n === book!.dpi ? `${n} dpi (book)` : `${n} dpi`]), pr.dpi, (v) => { pr.dpi = v; render(); }));
    const first = book!.pages[0]!;
    const pagePx = (first.widthIn + spec.bleed * 2) * pr.dpi * (first.heightIn + spec.bleed * 2) * pr.dpi;
    const heavy = pr.dpi > 300 && (pr.mode === 'shop' || pr.mode === 'pod') ? `At ${pr.dpi} dpi each page is about ${Math.round(pagePx / 1e6)} megapixels. A long book can run out of memory in the browser; try 300 dpi if it fails.` : '';
    const bound = spec.binding === 'perfect' || spec.binding === 'hardcover';
    let coverBlock: HTMLElement | null = null;
    if (bound && book!.pages.length >= 2) {
      const estimate = spineWidth(checkCount(book!.pages.length, spec.binding).total);
      if (cover.spine === null) cover.spine = estimate;
      const spineIn = h('input', { type: 'number', min: '0', max: '5', step: '0.001', value: String(cover.spine), 'aria-label': 'Spine width in inches' });
      spineIn.addEventListener('change', () => { const v = Number(spineIn.value); cover.spine = Number.isFinite(v) && v >= 0 ? v : estimate; });
      coverBlock = h('div', { class: 'sec stack' },
        h('h4', { class: 'label' }, 'Cover wrap'),
        h('p', { class: 'note flush' }, `One flat PDF page: back cover, spine and front cover. The first page is the front and the last is the back.${spec.binding === 'hardcover' ? ' Includes the board wrap.' : ''} Ask your printer for the real spine width; ${estimate} in is an estimate.`),
        h('div', { class: 'xd-row-end-wrap' },
          h('label', { class: 'field' }, 'Spine width (in)', spineIn),
          btn('Make the cover PDF', () => void run('Cover PDF', () => exportCoverPdf(studio, { spine: cover.spine ?? estimate, marks: pr.marks, dpi: pr.dpi }, (m) => (progress.textContent = m)), `${name}-cover.pdf`))));
    }
    const miniZine = pr.mode === 'minizine';
    const order = miniZine
      ? h('div', { class: 'stack' },
        h('ol', { class: 'mini-zine-sheet', 'aria-label': 'Mini-zine sheet, top row then bottom row' }, miniZineCells().map((cell) => {
          const slot = plan.order[cell.slot];
          const label = slot == null ? 'Blank' : cell.slot === 0 ? '1 · Front' : cell.slot === 7 ? '8 · Back' : String(slot + 1);
          return h('li', { class: slot == null ? 'blank' : '' },
            h('span', { class: 'mini-zine-page' }, label),
            h('small', {}, cell.rotated ? 'Upside down' : 'Upright'));
        })),
        h('p', { class: 'note flush' }, 'Print the artwork sheet single-sided. Fold on the dashed lines and cut the solid center line. The PDF includes the folding steps.'))
      : h('div', { class: 'order', 'aria-label': 'Page order' },
        plan.order.map((s) => h('span', { class: `chip${s === null ? ' blank' : ''}`, title: s === null ? 'Blank page, added' : `Page ${s + 1}` }, s === null ? 'blank' : String(s + 1))));
    const file = `${name}-${pr.mode === 'shop' ? 'print' : pr.mode === 'pod' ? 'interior' : pr.mode}.pdf`;
    return h('div', { class: 'stack' },
      h('p', { class: 'note flush' }, `${kind ? kind.label : 'Custom'}: ${book!.pages[0]!.widthIn}″ × ${book!.pages[0]!.heightIn}″, ${spec.bleed}″ bleed.${ownNote} Change it in the Print desk.`),
      cards, settings,
      h('div', {}, h('h4', { class: 'label' }, miniZine ? 'Sheet layout' : 'Page order'), order),
      plan.message ? h('p', { class: 'warnline' }, plan.message) : null,
      heavy ? h('p', { class: 'warnline' }, heavy) : null,
      issues.length
        ? h('details', {}, h('summary', {}, issues.length + (issues.length === 1 ? ' page to review' : ' pages to review')),
          ...issues.map(({ page, number, warnings }) => h('section', { class: 'print-review-page' },
            h('button', { class: 'btn', type: 'button', onclick: () => {
              modal.close('closed');
              location.hash = '#desk/' + book!.id + '/' + page.id + '/print';
            } }, 'Review page ' + number),
            h('ul', { class: 'check' }, warnings.map((c) => h('li', { class: 'warn' }, c.target
              ? h('button', { type: 'button', onclick: () => { modal.close('closed'); openTextFrame(book!.id, c.target!.pageId, c.target!.frameId); } }, c.text)
              : c.text))))))
        : h('p', { class: 'note flush' }, 'Checks before printing: nothing to fix.'),
      coverBlock,
      h('div', { class: 'xd-end' },
        btn(miniZine ? 'Download mini-zine PDF' : 'Make the PDF', () => void run('Print PDF', () => exportPrintPdf(studio, { ...pr }, (m) => (progress.textContent = m)), file), true)),
    );
  }

  // ---- Export files

  const fo: FilesOptions = { format: 'png', seps: ['all'], background: 'white', colour: 'colour', borders: true, range: { from: 1, to: book.pages.length } };
  let dpi = book.dpi;
  const motion: MotionOptions = { ...DEFAULT_MOTION };
  const templateNote = h('p', { class: 'note', 'aria-live': 'polite' }, templateById(motion.template).note);
  const currentPage = open.page && open.page >= 1 && open.page <= book.pages.length
    ? Math.round(open.page)
    : Math.max(1, book.pages.findIndex((p) => p.id === book.lastPageId) + 1);
  // 2Dope: the whole book as a motion comic, or this page / one panel as a 2Dope artwork
  type DopeScope = 'book' | 'page' | 'panel';
  let dopeScope: DopeScope = 'book';
  let dopePanel = 0;
  const pagePanels = derivePanels(book.pages[currentPage - 1]!).length;
  const dopeHints: Record<DopeScope, string> = {
    book: 'A 2Dope project: each page a comp with one layer per panel and balloon, and a camera that reads the book panel by panel.',
    page: 'A 2Dope artwork of this page: one layer per panel and balloon. Open it in 2Dope, or drop it into a shot (+ Media, My Assets).',
    panel: 'A 2Dope artwork the size of the panel: each layer its own 2Dope layer, balloons as live captions. Drop it into a shot or open it.',
  };
  const scroll: ScrollOptions = { range: { from: 1, to: book.pages.length }, gap: DEFAULT_SCROLL_GAP, background: '#ffffff', width: 800, sliceHeight: 1280, format: 'png', quality: DEFAULT_QUALITY, trim: false };
  // Page-break art: a book image between pages (and optionally after the last), kept for the dialog
  const breakSet = { key: '' as string, fit: 'width' as BreakArt['fit'], end: false };
  const breakImages = new Map<string, ImageBitmap>();
  async function breakArt({ key, fit, end } = breakSet, cache: Map<string, ImageBitmap> | null = breakImages) {
    if (!key) return null;
    let image = cache?.get(key);
    if (!image) {
      const bytes = await studio.store.getAsset(key);
      if (!bytes) return null;
      image = await createImageBitmap(new Blob([bytes as BlobPart], { type: 'image/png' }));
      if (cache) {
        if (modal.closed) { image.close(); return null; }
        const existing = cache.get(key);
        if (existing) { image.close(); image = existing; }
        else cache.set(key, image);
      }
    }
    return { image, fit, end };
  }
  function downloadScroll(format: 'png' | 'zip', done?: (blob: Blob) => void): void {
    const options = { ...scroll, range: { ...scroll.range } };
    const artwork = { ...breakSet };
    const exportComic = format === 'png' ? exportScrollPng : exportScroll;
    let report = '';
    void run(format === 'png' ? 'Long PNG' : 'Vertical scroll', async () => {
      const art = await breakArt(artwork, null);
      try {
        return await exportComic(studio, { ...options, breakArt: art }, (m) => { progress.textContent = m; report = /^\d+ image/.test(m) ? m + '.' : report; });
      } finally {
        art?.image.close();
      }
    }, `${name}-scroll.${format}`, () => report, done);
  }
  function scrollTab(): HTMLElement {
    const field = (label: string, value: number, min: number, max: number, apply: (v: number) => void) => {
      const input = h('input', { type: 'number', value, min, max, step: 1, 'aria-label': label });
      input.addEventListener('change', () => {
        const v = Math.round(Math.max(min, Math.min(max, input.valueAsNumber || min)));
        input.value = String(v); apply(v); refreshPreview();
      });
      return h('label', { class: 'field' }, label, input);
    };
    const color = h('input', { type: 'color', value: scroll.background ?? '#ffffff', 'aria-label': 'Scroll background colour' });
    color.addEventListener('change', () => { scroll.background = color.value; refreshPreview(); });
    const preview = h('div', { class: 'scroll-preview', 'aria-live': 'polite' }, h('p', { class: 'note' }, 'Preparing preview…'));
    let revision = 0;
    async function refreshPreview(): Promise<void> {
      const id = ++revision;
      try {
        const canvas = await scrollPreview(studio, { ...scroll, range: { ...scroll.range }, breakArt: await breakArt() }, 140);
        if (id !== revision || !preview.isConnected) return;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', 'Preview of the first pages of the scroll');
        preview.replaceChildren(canvas, h('p', { class: 'note' }, 'First pages as readers will scroll them'));
      } catch (error) {
        if (id === revision) preview.replaceChildren(h('p', { class: 'warnline' }, error instanceof Error ? error.message : String(error)));
      }
    }
    const assets = book!.assets ?? [];
    const artSelect = h('select', { 'aria-label': 'Page-break art' },
      h('option', { value: '' }, 'None (plain gap)'),
      assets.map((a) => h('option', { value: a.key, selected: a.key === breakSet.key }, a.name)));
    artSelect.addEventListener('change', () => { breakSet.key = artSelect.value; render(); });
    const addArt = h('input', { type: 'file', accept: IMAGE_ACCEPT, 'aria-label': 'Add page-break art image' });
    addArt.addEventListener('change', async () => {
      const file = addArt.files?.[0];
      if (!file) return;
      try {
        const { asset, bytes } = await prepareAsset(file, askToReduce);
        await studio.addAssets([asset], new Map([[asset.key, bytes]]));
        breakSet.key = asset.key;
        render();
      } catch (error) { progress.textContent = error instanceof Error ? error.message : String(error); }
    });
    const breakControls = breakSet.key ? h('div', { class: 'spread-links' },
      seg<BreakArt['fit']>([{ id: 'width', label: 'Full width' }, { id: 'natural', label: 'Actual size' }], breakSet.fit, (v) => { breakSet.fit = v; render(); }, 'Break art size'),
      check('Also after the last page', breakSet.end, (v) => { breakSet.end = v; refreshPreview(); })) : null;
    queueMicrotask(() => void refreshPreview());
    const fmt = formatInfo(scroll.format ?? 'png');
    const numField = (label: string, value: number, min: number, max: number, step: number, apply: (v: number) => void, hint: string) => {
      const input = h('input', { type: 'number', value, min, max, step, inputmode: 'numeric', 'aria-label': label });
      input.addEventListener('change', () => { apply(Math.round(input.valueAsNumber || value)); render(); });
      return h('label', { class: 'field' }, label, input, h('small', { class: 'note' }, hint));
    };
    const setupSel = h('select', { 'aria-label': 'Set up for' },
      SCROLL_SETUPS.map((st) => h('option', { value: st.id }, st.label)),
      h('option', { value: 'custom' }, 'Custom (my own numbers)'));
    const current = setupMatching({ width: scroll.width!, sliceHeight: scroll.sliceHeight!, format: scroll.format!, quality: scroll.quality! });
    setupSel.value = current?.id ?? 'custom';
    setupSel.addEventListener('change', () => {
      const st = SCROLL_SETUPS.find((x) => x.id === setupSel.value);
      if (!st) return;
      Object.assign(scroll, { width: st.width, sliceHeight: st.sliceHeight, format: st.format, quality: st.quality });
      render();
    });
    const est = scrollEstimate(book!, scroll);
    const qualityPct = Math.round((scroll.quality ?? DEFAULT_QUALITY) * 100);
    const qualityInput = h('input', { type: 'range', min: 30, max: 100, step: 5, value: qualityPct, 'aria-label': 'Image quality' });
    const qualityOut = h('output', {}, `${qualityPct}%`);
    qualityInput.addEventListener('input', () => { qualityOut.textContent = `${qualityInput.value}%`; });
    qualityInput.addEventListener('change', () => { scroll.quality = clampQuality(Number(qualityInput.value) / 100); render(); });
    const checklist = ['Every drawing, character and font is mine, or I have permission to use it (and I have credited anyone who helped).',
      'I zoomed out in the preview: the lettering is easy to read on a phone.',
      'I checked the upload rules of the site I am posting to (width, height, file size).',
      'I saved my .inkflo book file somewhere safe. The images are not editable.'];
    return h('div', { class: 'scroll-tab' },
      h('div', { class: 'stack' },
        h('h3', {}, 'Vertical scroll'),
        h('details', { class: 'note', open: book!.pages.length <= 2 },
          h('summary', {}, 'New to web comics? Three steps'),
          h('ol', {},
            h('li', {}, 'Pick a setup below. “Standard web column” is a safe start.'),
            h('li', {}, 'Look at the preview, then set the space between pages: a bigger gap is a longer pause.'),
            h('li', {}, 'Download the package, then upload the numbered images in order to the site you publish on.'))),
        h('label', { class: 'field' }, 'Set up for', setupSel),
        h('p', { class: 'note' }, (setupMatching({ width: scroll.width!, sliceHeight: scroll.sliceHeight!, format: scroll.format!, quality: scroll.quality! })?.note ?? 'Your own numbers. Check them against the site you publish on.') + ' Sites differ, so check theirs.'),
        h('div', { class: 'export-app-fields' },
          field('First page', scroll.range.from, 1, book!.pages.length, (v) => (scroll.range.from = v)),
          field('Last page', scroll.range.to, 1, book!.pages.length, (v) => (scroll.range.to = v)),
          field('Space between pages (px)', scroll.gap, 0, 960, (v) => (scroll.gap = v))),
        h('details', { class: 'advanced', open: !current },
          h('summary', {}, 'Size, format and file weight'),
          h('div', { class: 'export-app-fields' },
            numField('Width (px)', scroll.width!, SCROLL_WIDTH_RANGE.min, SCROLL_WIDTH_RANGE.max, 10, (v) => (scroll.width = clampWidth(v)), `${SCROLL_WIDTH_RANGE.min} to ${SCROLL_WIDTH_RANGE.max}`),
            numField('Tallest image (px)', scroll.sliceHeight!, SCROLL_SLICE_RANGE.min, SCROLL_SLICE_RANGE.max, 10, (v) => (scroll.sliceHeight = clampSlice(v)), 'Long episodes are cut into pieces this tall')),
          h('div', { class: 'spread-links' },
            select<WebFormat>('Image format', WEB_FORMATS.map((f) => [f.id, f.label] as [WebFormat, string]), scroll.format!, (v) => { scroll.format = v; render(); }),
            fmt.lossy ? h('label', { class: 'field' }, 'Quality ', qualityOut, qualityInput) : null),
          check('Trim empty space at the very top and bottom', !!scroll.trim, (v) => { scroll.trim = v; render(); }),
          fmt.alpha ? null : h('p', { class: 'note' }, 'JPG cannot be see-through, so any transparent areas are filled white.'),
          h('p', { class: 'note' }, 'Smaller files upload faster and load faster for readers. If a site rejects a file, try WebP or JPG, or lower the quality.')),
        h('p', { class: 'note', 'aria-live': 'polite' }, `${est.images} image${est.images === 1 ? '' : 's'} · ${est.width} px wide · about ${est.rows} px tall in all${scroll.trim ? ' (before trimming)' : ''}. The exact file sizes show when it is done.`),
        h('div', { class: 'spread-links' },
          select('Scroll background', [['white', 'White'], ['transparent', 'Transparent'], ['custom', 'Custom colour']], scroll.background === null ? 'transparent' : scroll.background === '#ffffff' ? 'white' : 'custom', (v) => {
            scroll.background = v === 'transparent' ? null : v === 'white' ? '#ffffff' : '#d9e2df'; render();
          }), scroll.background && scroll.background !== '#ffffff' ? color : null),
        h('fieldset', { class: 'break-art' },
          h('legend', {}, 'Page-break art'),
          h('p', { class: 'note' }, 'Add a divider, footer or “to be continued” banner in the break after each page.'),
          h('div', { class: 'spread-links' }, h('label', { class: 'field' }, 'Image', artSelect), h('label', { class: 'field' }, 'Add an image', addArt)),
          breakControls),
        h('details', { class: 'note' },
          h('summary', {}, 'Before you post'),
          h('ul', { class: 'check' }, checklist.map((t) => h('li', {}, check(t, false, () => {}))))),
        h('div', { class: 'spread-links' },
          btn(`Download scroll package (${fmt.short})`, () => downloadScroll('zip'), true),
          btn('Download one long PNG', () => downloadScroll('png'))),
        h('p', { class: 'note' }, 'The package is numbered images plus a simple reader page and a READ ME. The long image is always a PNG.')),
      preview);
  }
  // ---- Website (Publish Kit)
  const site = siteDefaults(book);
  let supportOpen = !!book.web?.support?.length;
  /** One row per service. Rows save as they are filled in, so redrawing the tab keeps them. */
  function supportFields(): HTMLElement {
    const row = (kind: SupportKind) => {
      const saved = book!.web?.support?.find((l) => l.kind === kind);
      const url = h('input', { type: 'url', value: saved?.url ?? '', placeholder: 'https://', 'aria-label': `${SUPPORT_NAMES[kind]} address` });
      const label = h('input', { value: saved?.label ?? '', placeholder: SUPPORT_NAMES[kind], maxlength: MAX_SUPPORT_LABEL, 'aria-label': `${SUPPORT_NAMES[kind]} card text` });
      const problem = h('p', { class: 'warnline', role: 'alert', hidden: true });
      const save = () => {
        const others = (book!.web?.support ?? []).filter((l) => l.kind !== kind);
        const checked = url.value.trim() ? checkSupportUrl(url.value) : null;
        problem.hidden = !checked || 'url' in checked;
        problem.textContent = checked && 'error' in checked ? `${SUPPORT_NAMES[kind]}: ${checked.error} This link is not published.` : '';
        studio.editSupport(checked && 'url' in checked ? [...others, { kind, url: checked.url, label: label.value }] : others);
        if (checked && 'url' in checked) url.value = checked.url;
      };
      url.addEventListener('change', save);
      label.addEventListener('change', save);
      return h('div', {},
        h('div', { class: 'export-app-fields' },
          h('label', { class: 'field' }, SUPPORT_NAMES[kind], url),
          h('label', { class: 'field' }, 'Card text (optional)', label)),
        problem);
    };
    const box = h('details', { class: 'advanced', open: supportOpen },
      h('summary', {}, 'Support links (optional)'),
      h('p', { class: 'note' }, 'Adds a support page to the website. Anyone can see these links. Saved with the book.'),
      h('div', { class: 'stack' }, SUPPORT_KINDS.map(row)));
    box.addEventListener('toggle', () => (supportOpen = box.open));
    return box;
  }
  function webTab(): HTMLElement {
    const pageField = (label: string, value: number, apply: (v: number) => void) => {
      const input = h('input', { type: 'number', value, min: 1, max: book!.pages.length, step: 1, 'aria-label': label });
      input.addEventListener('change', () => { apply(Math.round(Math.max(1, Math.min(book!.pages.length, input.valueAsNumber || value)))); render(); });
      return h('label', { class: 'field' }, label, input);
    };
    const from = Math.min(site.range.from, site.range.to);
    const to = Math.max(site.range.from, site.range.to);
    const count = to - from + 1;
    const thumbs = h('div', { class: 'spread-links', role: 'group', 'aria-label': 'First pages of the website' });
    for (let i = from - 1; i < Math.min(to, from + 2); i++) {
      const slot = h('div', {});
      thumbs.append(slot);
      void thumb(i, 'all').then((c) => slot.append(c), () => {});
    }
    const fmt = formatInfo(site.format);
    return h('div', { class: 'stack' },
      h('h3', {}, 'Website'),
      h('p', { class: 'note flush' }, 'A zip that is already a working comic site: unzip it, open index.html, or put the folder on a free host. The steps are inside, in README-PUBLISH.md.'),
      h('div', { class: 'export-app-fields' },
        pageField('First page', site.range.from, (v) => (site.range.from = v)),
        pageField('Last page', site.range.to, (v) => (site.range.to = v))),
      h('div', { class: 'spread-links' },
        select('Readers', [['pages', 'Turn pages'], ['scroll', 'Scroll down']], site.mode, (v) => { site.mode = v; render(); }),
        select('Image width', [[1080, '1080 px (phones)'], [1600, '1600 px (sharp)'], [2400, '2400 px (large)']], site.width, (v) => { site.width = v; render(); }),
        select<WebFormat>('Image format', WEB_FORMATS.map((f) => [f.id, f.label] as [WebFormat, string]), site.format, (v) => { site.format = v; render(); })),
      supportFields(),
      thumbs,
      h('p', { class: 'note' }, `${count} page${count === 1 ? '' : 's'} · ${site.width} px wide · ${fmt.short}${printOf(book!).rtl && site.mode === 'pages' ? ' · reads right to left' : ''}. Only finished art is published: no pencil, script notes or blank print pages.`),
      h('div', { class: 'spread-links' },
        btn('Download website', () => void run('Website', () => exportSite(studio, { ...site, range: { ...site.range } }, (m) => (progress.textContent = m)), `${name}-website.zip`), true)));
  }

  const psd = { mode: 'art' as PsdMode, dpi: book.dpi, from: currentPage, to: currentPage };
  const publishing = { from: 1, to: book.pages.length, dpi: book.dpi, format: 'package' as PublishingFormat };
  function publishingTab(): HTMLElement {
    const summary = h('p', { class: 'note', 'aria-live': 'polite' });
    const warning = h('p', { class: 'warnline' });
    const plan = () => publishingPlan(book!, publishing, publishing.dpi);
    const refresh = () => {
      const p = plan();
      summary.textContent = `${p.pages.length} page${p.pages.length === 1 ? '' : 's'} in book order · ${p.trimLabel} · ${publishing.dpi} dpi. ${publishing.format === 'package' ? 'PDF + one layered PSD per page + lettering text and page sizes.' : 'One multipage PDF with a rendered image on each page.'}`;
      warning.textContent = p.tooLarge ? 'Too large for browser export. Choose a lower resolution.' : '';
      downloadBtn.disabled = exporting || p.tooLarge || !p.pages.length;
      downloadBtn.textContent = publishing.format === 'package' ? 'Download publishing ZIP' : 'Download multipage PDF';
    };
    const pageInput = (label: string, key: 'from' | 'to') => {
      const input = h('input', { type: 'number', min: 1, max: book!.pages.length, step: 1, value: publishing[key], 'aria-label': label });
      input.addEventListener('change', () => {
        publishing[key] = Math.max(1, Math.min(book!.pages.length, Math.round(input.valueAsNumber || 1)));
        input.value = String(publishing[key]); refresh();
      });
      return h('label', { class: 'field' }, label, input);
    };
    const downloadBtn = btn('Download publishing ZIP', () => {
      const options = { ...publishing };
      const p = plan();
      void run('Publishing export', () => exportPublishing(studio, options, options.dpi, options.format, (m) => (progress.textContent = m)), options.format === 'package' ? p.packageFile : p.pdfFile).then(refresh);
    }, true);
    refresh();
    return h('div', { class: 'stack' },
      h('h3', {}, 'Continue in InDesign or Affinity'),
      h('p', { class: 'note' }, 'Export the whole book or a page range for assembling and finishing a publication in another app.'),
      select<PublishingFormat>('Publishing format', [['package', 'PDF + layered PSDs (ZIP)'], ['pdf', 'Multipage PDF']], publishing.format, (v) => { publishing.format = v; refresh(); }),
      h('div', { class: 'export-app-fields' }, pageInput('First page', 'from'), pageInput('Last page', 'to'),
        select('Resolution', [...new Set([book!.dpi, 150, 300, 600])].sort((a, b) => a - b).map((n): [number, string] => [n, n + ' dpi']), publishing.dpi, (v) => { publishing.dpi = v; refresh(); })),
      btn('All pages', () => { publishing.from = 1; publishing.to = book!.pages.length; render(); }),
      summary, warning,
      h('p', { class: 'note' }, 'The PDF preserves appearance as page images. The PSDs preserve separate artwork layers; lettering and vector art are pixels. The ZIP includes original lettering text to copy into new text frames. It is not a native InDesign or Affinity document.'),
      h('p', { class: 'note' }, 'Pages keep their own trim sizes, without bleed, crop marks or extra binding blanks. InDesign: place the PDF pages or link the PSDs. Affinity: open the PDF, or open the PSDs individually to edit artwork layers. Keep an .inkflo backup for original lettering and script edits.'),
      downloadBtn);
  }
  function appsTab(): HTMLElement {
    const summary = h('section', { class: 'psd-summary', 'aria-label': 'What will be exported', 'aria-live': 'polite' });
    const plan = () => psdPlan(book!, { from: psd.from, to: psd.to }, psd.mode, psd.dpi, name);
    const refresh = () => {
      const p = plan();
      downloadBtn.disabled = exporting || p.tooLarge || !p.pages.length;
      downloadBtn.textContent = p.pages.length > 1 ? 'Download ZIP of PSDs' : 'Download layered PSD';
      summary.replaceChildren(
        h('dl', {},
          h('dt', {}, 'Pages'), h('dd', {}, p.pagesLabel),
          h('dt', {}, 'Size'), h('dd', {}, p.trimLabel),
          h('dt', {}, 'Pixels'), h('dd', {}, p.pixelsLabel),
          h('dt', {}, 'File'), h('dd', {}, h('code', {}, p.file))),
        h('h4', { class: 'label' }, psd.mode === 'template' ? 'Drawing template contains' : 'Keep artwork contains'),
        h('ul', {}, p.contents.map((c) => h('li', {}, c))));
      if (p.tooLarge) summary.append(h('p', { class: 'warnline' }, 'Too large for browser export at ' + psd.dpi + ' dpi. Choose a lower resolution.'));
      // what the first page will look like in the other app: artwork, or the empty template
      const id = ++psdRevision;
      const first = (p.pages[0] ?? 1) - 1;
      void thumb(first, 'all', { art: psd.mode === 'art' }).then((c) => {
        if (id !== psdRevision || !summary.isConnected) return;
        summary.prepend(h('figure', { class: 'psd-thumb' }, c, h('figcaption', {}, psd.mode === 'template' ? 'Template: layout and lettering' : 'Page ' + (first + 1))));
      });
    };
    let psdRevision = 0;
    const pageInput = (label: string, key: 'from' | 'to') => {
      const input = h('input', { type: 'number', 'aria-label': label, min: 1, max: book!.pages.length, step: 1, value: psd[key] });
      input.addEventListener('change', () => {
        psd[key] = Math.max(1, Math.min(book!.pages.length, Math.round(input.valueAsNumber || currentPage)));
        input.value = String(psd[key]);
        refresh();
      });
      return h('label', { class: 'field' }, label, input);
    };
    const downloadBtn = btn('Download layered PSD', () => {
      const { from, to, mode, dpi: resolution } = psd;
      const p = plan();
      void run('Layered PSD', () => exportPsd(studio, { from, to }, mode, resolution, (m) => (progress.textContent = m)), p.file).then(refresh);
    }, true);
    refresh();
    return h('div', { class: 'stack' },
      h('div', {}, h('h3', {}, 'Export for drawing'), h('p', { class: 'note' }, 'Plan and letter here, then keep drawing in Procreate, Photoshop, Affinity or Clip Studio Paint. One page downloads a layered PSD; a range downloads a ZIP of PSDs.')),
      seg<PsdMode>([{ id: 'art', label: 'Keep artwork' }, { id: 'template', label: 'Drawing template' }], psd.mode, (v) => { psd.mode = v; render(); }, 'PSD contents'),
      h('div', { class: 'export-app-fields' }, pageInput('First page', 'from'), pageInput('Last page', 'to'),
        select('Resolution', [[book!.dpi, book!.dpi + ' dpi (book)'], ...[150, 300, 600].filter((n) => n !== book!.dpi).map((n): [number, string] => [n, n + ' dpi'])], psd.dpi, (v) => { psd.dpi = v; refresh(); })),
      summary,
      h('p', { class: 'note' }, 'In Procreate, use Gallery → Import. In Photoshop, Affinity or Clip Studio Paint, open the PSD as a document. Panel masks are written as group masks; check how your app treats them before relying on clipping.'),
      downloadBtn);
  }
  const inks: InkPair = ['#d49a55', '#243755'];
  function twoInkOptions(from: HTMLInputElement, to: HTMLInputElement): HTMLElement {
    const chart = h('div', { class: 'ink-chart', 'aria-label': 'Ink tint chart' });
    const preview = h('div', { class: 'ink-proof' });
    const levels = [0, 0.25, 0.5, 0.75, 1];
    let revision = 0;
    let timer = 0;
    const fields = inks.map((value, i) => {
      const colour = h('input', { type: 'color', value });
      colour.addEventListener('input', () => { inks[i] = colour.value; update(); });
      return h('label', { class: 'mini' }, colour, i === 0 ? 'Ink 1 · midtones' : 'Ink 2 · shadows');
    });
    const details = h('details', { class: 'option two-ink' },
      h('summary', {}, 'Two-ink print'),
      h('p', {}, 'Convert finished art to two ink densities. The ZIP includes both grayscale plates and an overprint proof at the page range and resolution above.'),
      h('div', { class: 'spread-links' }, fields),
      h('div', { class: 'two-ink-preview' }, h('div', {},
        h('p', {}, 'Tint chart · Ink 1 across, Ink 2 down'), chart), preview),
      btn('Export two-ink plates', () => {
        const pair: InkPair = [...inks];
        const resolution = dpi;
        const range = { ...fo.range! };
        void run('Two-ink plates', () => exportTwoInks(studio, pair, resolution, range, (m) => (progress.textContent = m)), `${name}-two-ink.zip`);
      }));
    function update(): void {
      chart.replaceChildren(h('span', {}),
        ...levels.map((n) => h('span', {}, Math.round(n * 100) + '%')),
        ...levels.flatMap((b) => [h('span', {}, Math.round(b * 100) + '%'), ...levels.map((a) => {
          const label = 'Ink 1 ' + Math.round(a * 100) + '%, ink 2 ' + Math.round(b * 100) + '%';
          return h('span', { class: 'ink-swatch', title: label, 'aria-label': label, style: 'background:rgb(' + inkMix(inks, a, b).join(',') + ')' });
        })]));
      clearTimeout(timer);
      const id = ++revision;
      if (!details.open) return;
      timer = window.setTimeout(async () => {
        const first = Math.min(fo.range!.from, fo.range!.to);
        const index = Math.max(0, Math.min(book!.pages.length - 1, Math.floor(first) - 1));
        const page = book!.pages[index]!;
        try {
          const canvas = await twoInkProof(studio, page, [...inks]);
          if (id !== revision || !details.isConnected) return;
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', 'Two-ink proof of page ' + (index + 1));
          preview.replaceChildren(canvas, h('p', {}, 'Page ' + (index + 1) + ' · overprint proof'));
        } catch (error) {
          if (id === revision) preview.textContent = error instanceof Error ? error.message : String(error);
        }
      }, 120);
    }
    details.addEventListener('toggle', update);
    from.addEventListener('change', update);
    to.addEventListener('change', update);
    return details;
  }

  // ---- Web image: one page (a strip) as a PNG sized in pixels
  const web = { page: currentPage, width: WEB_WIDTH, format: 'png' as WebFormat, quality: DEFAULT_QUALITY };
  function webImage(): HTMLElement {
    const info = h('p', { class: 'note flush', 'aria-live': 'polite' });
    const preview = h('div', { class: 'export-previews' });
    const go = btn('Download image', () => {
      const page = book!.pages[web.page - 1]!;
      void run('Web image', async () => {
        const blob = await exportWebImage(studio, page, web.width, web.format, web.quality);
        const s = webSize(page, web.width);
        queueMicrotask(() => { info.textContent = `${s.width} × ${s.height} px · ${formatBytes(blob.size)} ${formatInfo(web.format).short}`; });
        return blob;
      }, `${pageFileStem(page, web.page, name)}-${webSize(page, web.width).width}px.${formatInfo(web.format).ext}`);
    }, true);
    const refresh = () => {
      const page = book!.pages[web.page - 1]!;
      const s = webSize(page, web.width);
      info.textContent = s.tooLarge
        ? `${s.width} × ${s.height} px is too large for the browser. Choose a smaller width.`
        : `${s.width} × ${s.height} px ${formatInfo(web.format).short} · page ${web.page} (${page.widthIn}″ × ${page.heightIn}″ trim)`;
      go.disabled = exporting || s.tooLarge;
      void thumb(web.page - 1, 'all').then((c) => preview.replaceChildren(h('figure', {}, c, h('figcaption', {}, 'Page ' + web.page))));
    };
    const pageField = h('input', { type: 'number', min: 1, max: book!.pages.length, value: web.page, 'aria-label': 'Page' });
    pageField.addEventListener('change', () => { web.page = Math.max(1, Math.min(book!.pages.length, Math.round(pageField.valueAsNumber || 1))); pageField.value = String(web.page); refresh(); });
    const widthField = h('input', { type: 'number', min: 200, max: 16384, step: 10, value: web.width, 'aria-label': 'Width in pixels' });
    widthField.addEventListener('change', () => { web.width = Math.max(200, Math.min(16384, Math.round(widthField.valueAsNumber || WEB_WIDTH))); widthField.value = String(web.width); refresh(); });
    const presets = h('div', { class: 'type-toggles' }, ([[1080, 'Phone 1080'], [1600, 'Web 1600'], [2400, 'Large 2400']] as const).map(([w, label]) =>
      h('button', { class: 'btn', type: 'button', onclick: () => { web.width = w; widthField.value = String(w); refresh(); } }, label)));
    queueMicrotask(refresh);
    return h('div', { class: 'option xd-stack' },
      h('b', {}, 'Web image'),
      h('p', {}, 'One page, such as a strip, as a single image sized in pixels for phones, social posts and websites. Lettering and your Artist mark included. PNG is sharpest; WebP and JPG make much smaller files.'),
      h('div', { class: 'export-app-fields' }, h('label', { class: 'field' }, 'Page', pageField), h('label', { class: 'field' }, 'Width (px)', widthField)),
      presets,
      h('div', { class: 'spread-links' },
        select<WebFormat>('Format', WEB_FORMATS.map((f) => [f.id, f.label] as [WebFormat, string]), web.format, (v) => { web.format = v; render(); }),
        formatInfo(web.format).lossy ? (() => {
          const q = h('input', { type: 'range', min: 30, max: 100, step: 5, value: Math.round(web.quality * 100), 'aria-label': 'Image quality' });
          const out = h('output', {}, `${Math.round(web.quality * 100)}%`);
          q.addEventListener('input', () => { out.textContent = `${q.value}%`; });
          q.addEventListener('change', () => { web.quality = clampQuality(Number(q.value) / 100); });
          return h('label', { class: 'field' }, 'Quality ', out, q);
        })() : null),
      info,
      h('div', { class: 'xd-row-between' }, preview, go));
  }

  // ---- Game engine package: manifest, panel cut-outs, art and lettering apart, dialogue script
  const game = { from: 1, to: book.pages.length, width: 2048, dialogue: 'both' as DialogueFormat };
  function gamePackage(): HTMLElement {
    const info = h('p', { class: 'note flush', 'aria-live': 'polite' });
    const from = h('input', { type: 'number', min: 1, max: book!.pages.length, value: game.from, 'aria-label': 'From page', class: 'xd-page' });
    const to = h('input', { type: 'number', min: 1, max: book!.pages.length, value: game.to, 'aria-label': 'To page', class: 'xd-page' });
    const clampPage = (v: number) => Math.max(1, Math.min(book!.pages.length, Math.round(v || 1)));
    const refresh = () => {
      const a = Math.min(game.from, game.to), b = Math.max(game.from, game.to);
      const pages = book!.pages.slice(a - 1, b);
      const panels = pages.reduce((n, p) => n + derivePanels(p).length, 0);
      const balloons = pages.reduce((n, p) => n + p.balloons.length, 0);
      const tall = Math.max(...pages.map((p) => Math.round(p.heightIn * game.width / p.widthIn)));
      info.textContent = `${pages.length} page${pages.length === 1 ? '' : 's'} · ${panels} panel image${panels === 1 ? '' : 's'} · ${balloons} balloon${balloons === 1 ? '' : 's'} · pages ${game.width} px wide (up to ${tall} px tall)`;
    };
    from.addEventListener('change', () => { game.from = clampPage(from.valueAsNumber); from.value = String(game.from); refresh(); });
    to.addEventListener('change', () => { game.to = clampPage(to.valueAsNumber); to.value = String(game.to); refresh(); });
    queueMicrotask(refresh);
    const contents: [string, string][] = [
      ['manifest.json', 'pages, panels, camera boxes and balloons, in pixels'],
      ['panel-NN.png', 'each panel cut to its shape, transparent outside'],
      ['art.png · lettering.png', 'the page without words, and the words alone'],
      ['page.png', 'the finished page'],
      ['dialogue.yarn / .ink', 'the script for Yarn Spinner or Ink, tagged by panel'],
      ['README.md', 'loading examples for Unity, Godot and Unreal'],
    ];
    return h('div', { class: 'option xd-stack' },
      h('b', {}, 'Game engine package (.zip)'),
      h('p', {}, 'For Unity, Godot, Unreal, Ren’Py or your own reader: everything a game needs to show the comic panel by panel, with dialogue it can voice or restyle.'),
      h('dl', { class: 'game-contents' }, contents.flatMap(([f, d]) => [h('dt', {}, h('code', {}, f)), h('dd', {}, d)])),
      h('div', { class: 'xd-grid8' },
        h('label', { class: 'field' }, 'Pages', h('span', { class: 'page-range' }, from, h('span', {}, 'to'), to)),
        select('Page width', [[1024, '1024 px'], [2048, '2048 px'], [4096, '4096 px']], game.width, (v) => { game.width = v; refresh(); }),
        select('Dialogue', [['both', 'Yarn and Ink'], ['yarn', 'Yarn Spinner'], ['ink', 'Ink']], game.dialogue, (v) => (game.dialogue = v))),
      info,
      h('div', { class: 'xd-end-top' },
        btn('Export', () => void run('Game package', () => exportGamePackage(studio, { range: { from: Math.min(game.from, game.to), to: Math.max(game.from, game.to) }, width: game.width, dialogue: game.dialogue }, (m) => (progress.textContent = m)), `${name}-game.zip`), true)));
  }

  function filesTab(): HTMLElement {
    const sepBoxes = h('div', { class: 'xd-row-gap10' },
      (Object.keys(SEPARATION_LABEL) as Separation[]).map((s) => check(SEPARATION_LABEL[s], fo.seps.includes(s), (on) => {
        fo.seps = on ? [...fo.seps, s] : fo.seps.filter((x) => x !== s);
      })));
    const from = h('input', { type: 'number', min: 1, max: book!.pages.length, value: fo.range!.from, 'aria-label': 'From page', class: 'xd-page' });
    const to = h('input', { type: 'number', min: 1, max: book!.pages.length, value: fo.range!.to, 'aria-label': 'To page', class: 'xd-page' });
    from.addEventListener('change', () => (fo.range = { from: Number(from.value) || 1, to: fo.range!.to }));
    to.addEventListener('change', () => (fo.range = { from: fo.range!.from, to: Number(to.value) || book!.pages.length }));
    const range = h('label', { class: 'field' }, 'Pages', h('span', { class: 'page-range' }, from, h('span', {}, 'to'), to));
    // preview: the first page of the range as each ticked kind of image
    const filesPreview = h('div', { class: 'export-previews', 'aria-live': 'polite' });
    let filesRevision = 0;
    const refreshFiles = () => {
      const id = ++filesRevision;
      const first = Math.max(0, Math.min(book!.pages.length - 1, Math.min(fo.range!.from, fo.range!.to) - 1));
      void Promise.all(fo.seps.slice(0, 5).map(async (sep) => {
        const c = await thumb(first, sep, { background: fo.background, colour: fo.colour, borders: fo.borders });
        return h('figure', {}, c, h('figcaption', {}, SEPARATION_LABEL[sep]));
      })).then((figs) => {
        if (id !== filesRevision) return;
        filesPreview.replaceChildren(...(figs.length ? figs : [h('p', { class: 'note' }, 'Tick at least one kind of page to preview it.')]));
      });
    };
    const pageImages = h('div', { class: 'option xd-stack' },
        h('b', {}, 'Page images'),
        h('p', {}, 'Finished pages, or separations for colourists, inkers and letterers: inks only, colours only, pencils only, lettering only. Each kind goes in its own folder.'),
        sepBoxes,
        h('div', { class: 'xd-grid8' },
          select('Format', [['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']], fo.format, (v) => (fo.format = v)),
          select('Resolution', [[book!.dpi, `${book!.dpi} dpi (book)`], ...([150, 72] as const).filter((d) => d !== book!.dpi).map((d): [number, string] => [d, `${d} dpi (screen)`])], dpi, (v) => (dpi = v)),
          select('Separations on', [['white', 'White'], ['transparent', 'Transparent']], fo.background, (v) => (fo.background = v)),
          select('Colour', [['colour', 'Colour'], ['grey', 'Greyscale'], ['hard', 'Inks: hard black']], fo.colour, (v) => (fo.colour = v)),
          range),
        h('div', { class: 'xd-row-center' },
          check('Panel borders on inks', fo.borders, (v) => (fo.borders = v)),
          h('span', { class: 'spacer' }),
          btn('Export', () => {
            if (!fo.seps.length) {
              progress.textContent = 'Tick at least one kind of page.';
              return;
            }
            void run('Page images', () => exportPageFiles(studio, { ...fo, dpi }, (m) => (progress.textContent = m)), `${name}-pages.zip`);
          }, true)),
        filesPreview);
    // any option change refreshes the preview
    pageImages.addEventListener('change', () => queueMicrotask(refreshFiles));
    // grouped so the tab is one screen, not three (UI audit P1 9)
    const groups: Record<FilesGroup, () => (HTMLElement | null)[]> = {
      share: () => [webImage(),
      h('div', { class: 'option' },
        h('div', {}, h('b', {}, 'Comic archive (.cbz)'), h('p', {}, `Every page at ${book!.dpi} dpi with ComicInfo.xml, for comic readers.`)),
        btn('Export', () => void run('Comic archive', () => exportCbz(studio, (m) => (progress.textContent = m)), `${name}.cbz`))),
      h('div', { class: 'option' },
        h('div', {}, h('b', {}, 'Reader spreads (.pdf)'), h('p', {}, `Pages side by side as the reader sees them${printOf(book!).rtl ? ' (right to left)' : ''}, the cover alone. For proofing.`)),
        btn('Export', () => void run('Spreads', () => exportSpreadsPdf(studio, (m) => (progress.textContent = m)), `${name}-spreads.pdf`)))],
      production: () => [pageImages,
      h('div', { class: 'option' },
        h('div', {}, h('b', {}, 'Every layer separately (.zip)'), h('p', {}, 'Each layer as a transparent, page-sized PNG in page / panel / layer folders, so they stack back up in any app.')),
        btn('Export', () => void run('Layers', () => exportLayerFiles(studio, fo.range, (m) => (progress.textContent = m)), `${name}-layers.zip`))),
      twoInkOptions(from, to)],
      apps: () => [
      h('div', { class: 'option xd-stack' },
        h('div', { class: 'xd-row-start' },
          h('div', {}, h('b', {}, 'For 2Dope (.2dope)'),
            h('p', {}, dopeHints[dopeScope])),
          btn('Export', () => {
            const tag = `${name}${dopeScope === 'book' ? '-motion' : `-p${currentPage}${dopeScope === 'panel' ? `-panel${dopePanel + 1}` : ''}`}.2dope`;
            const say = (m: string) => (progress.textContent = m);
            void run(dopeScope === 'book' ? 'Motion comic' : '2Dope artwork', () => dopeScope === 'book'
              ? exportMotionComic(studio, motion, say)
              : dopeScope === 'page' ? exportPageArtwork(studio, currentPage - 1, motion, say)
              : exportPanelArtwork(studio, currentPage - 1, dopePanel, motion, say), tag);
          })),
        h('div', { class: 'xd-grid10' },
          select<DopeScope>('What', [['book', 'Whole book (motion comic)'], ['page', `Page ${currentPage}`], ...(pagePanels > 0 ? [['panel', 'One panel'] as [DopeScope, string]] : [])], dopeScope, (v) => { dopeScope = v; render(); }),
          ...(dopeScope === 'panel' ? [select<number>('Panel', Array.from({ length: pagePanels }, (_, i): [number, string] => [i, `Panel ${i + 1}`]), dopePanel, (v) => (dopePanel = v))] : []),
          select<MotionTemplateId>('Template', MOTION_TEMPLATES.map((t) => [t.id, t.label] as [MotionTemplateId, string]), motion.template ?? 'guided', (v) => { motion.template = v; templateNote.textContent = templateById(v).note; }),
          select('Frame', [['wide', '16:9 video'], ['tall', '9:16 phone'], ['page', 'Page shape']], motion.frame, (v) => (motion.frame = v)),
          select('Resolution', [[100, '100 dpi'], [150, '150 dpi'], [200, '200 dpi']], motion.dpi, (v) => (motion.dpi = v)),
          select('Per panel', [[1.2, '1.2 s'], [2, '2 s'], [3, '3 s'], [4, '4 s']], motion.panelHold, (v) => (motion.panelHold = v)),
          select('Frame rate', [[12, '12 fps'], [24, '24 fps'], [30, '30 fps']], motion.fps, (v) => (motion.fps = v)),
          select('Balloons', [['live', 'Live captions'], ['image', 'Images']], motion.captions, (v) => (motion.captions = v))),
        templateNote),
      gamePackage()],
      backup: () => [
      h('div', { class: 'option' },
        h('div', {}, h('b', {}, 'Book file (.inkflo)'), h('p', {}, 'The whole book with every stroke, to back up or open on another device.')),
        btn('Export', () => void run('Book file', () => studio.exportInkflo(), `${name}.inkflo`)))],
    };
    if (filesGroup === 'production') queueMicrotask(refreshFiles);
    return h('div', { class: 'stack' },
      seg<FilesGroup>([{ id: 'share', label: 'Share & read' }, { id: 'production', label: 'Production' }, { id: 'apps', label: 'Apps & games' }, { id: 'backup', label: 'Backup' }], filesGroup, (v) => {
        filesGroup = v;
        try { localStorage.setItem('inkflo:export-group', v); } catch { /* private mode */ }
        render();
      }, 'Kind of export'),
      h('p', { class: 'note flush' }, FILES_NOTE[filesGroup]),
      ...groups[filesGroup](),
    );
  }

  function advancedDestination(): void {
    tab = easyExport === 'pdf' || easyExport === 'publishing' ? 'publishing'
      : easyExport === 'drawing' ? 'apps' : easyExport === 'print' ? 'print'
      : easyExport === 'scroll' ? 'scroll' : easyExport === 'website' ? 'web' : 'files';
    if (easyExport === 'pdf' || easyExport === 'publishing') publishing.format = easyExport === 'pdf' ? 'pdf' : 'package';
    if (tab === 'files') filesGroup = easyExport === 'backup' ? 'backup' : 'share';
  }
  function switchMode(next: ExportMode): void {
    if (exporting || next === mode) return;
    ready = null;
    if (next === 'advanced') advancedDestination();
    else {
      easyExport = tab === 'publishing' ? publishing.format === 'pdf' ? 'pdf' : 'publishing'
        : tab === 'apps' ? 'drawing' : tab === 'print' ? 'print' : tab === 'scroll' ? 'scroll'
        : tab === 'web' ? 'website' : filesGroup === 'backup' ? 'backup'
        : easyExport === 'cbz' ? 'cbz' : 'image';
    }
    mode = next;
    try { localStorage.setItem('inkflo:export-mode', next); } catch { /* device storage may be unavailable */ }
    render();
    body.querySelector<HTMLButtonElement>('[aria-label="Export options"] button[aria-pressed="true"]')?.focus();
  }

  let moreOpen = false;
  /** Picture cards in place of a list: one radio group, arrow keys move between visible cards. */
  function exportCards(): HTMLElement {
    const first = book!.pages[0]!;
    const primary = primaryExports(first.widthIn, first.heightIn);
    const group = h('div', { class: 'export-cards', role: 'radiogroup', 'aria-label': 'Export as' });
    const main = h('div', { class: 'export-kinds' });
    const rest = h('div', { class: 'export-kinds' });
    const more = h('details', { class: 'export-more' }, h('summary', {}, 'More ways to export'), rest) as HTMLDetailsElement;
    more.open = moreOpen || !primary.includes(easyExport);
    more.addEventListener('toggle', () => { if (more.isConnected) moreOpen = more.open; });
    const pick = (id: EasyExport) => {
      if (exporting || id === easyExport) return;
      easyExport = id;
      if (!destinationFits(destinationById(destination), id, pr.mode)) setDestination('none');
      progress.textContent = '';
      render();
      body.querySelector<HTMLButtonElement>(`[data-export-kind="${id}"]`)?.focus({ preventScroll: true });
    };
    for (const k of [...EASY_EXPORTS].sort((a, b) => primary.indexOf(a.id) - primary.indexOf(b.id))) {
      const on = k.id === easyExport;
      const b = h('button', { type: 'button', class: 'export-kind', role: 'radio', 'aria-checked': String(on), 'aria-label': `${k.title}: ${k.hint}`, 'data-export-kind': k.id, tabindex: on ? 0 : -1, disabled: exporting },
        exportArt(k.id), h('strong', {}, k.title), h('span', {}, k.hint));
      b.addEventListener('click', () => pick(k.id));
      b.addEventListener('keydown', (e) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        const shown = [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')].filter((n) => n.getClientRects().length > 0);
        const i = shown.indexOf(b), step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? shown.length - 1 : (i + step + shown.length) % shown.length;
        const id = shown[next]?.dataset.exportKind as EasyExport | undefined;
        if (id) pick(id);
      });
      (primary.includes(k.id) ? main : rest).append(b);
    }
    group.append(main, more);
    return group;
  }

  function setDestination(id: DestinationId): void {
    destination = id;
    try { localStorage.setItem(destKey, id); } catch { /* device storage may be unavailable */ }
  }
  /** "Where is it going?": picking a place picks the card (and the print mode) it needs. */
  function destinationPicker(): HTMLElement {
    const d = destinationById(destination);
    const s = h('select', { 'aria-label': 'Where is it going?', disabled: exporting },
      DESTINATIONS.map((x) => h('option', { value: x.id, selected: x.id === d.id }, x.name)));
    s.addEventListener('change', () => {
      const next = destinationById(s.value);
      setDestination(next.id);
      if (next.export) easyExport = next.export;
      if (next.print) pr.mode = next.print;
      progress.textContent = '';
      render();
      body.querySelector<HTMLSelectElement>('select[aria-label="Where is it going?"]')?.focus();
    });
    return h('div', { class: 'export-destination' },
      h('label', { class: 'field' }, 'Where is it going?', s),
      h('p', { class: 'note' }, d.hint));
  }
  function checklistView(pages: number[]): HTMLElement {
    const items = exportChecklist(book!, pages, easyExport, destinationById(destination), (page) => printChecks(book!, page), { scrollWidth: scroll.width });
    const warns = items.filter((i) => i.level === 'warn').length;
    return h('section', { class: 'export-checks', 'aria-label': 'Before you export' },
      h('h4', {}, warns ? `Before you export: ${warns} thing${warns === 1 ? '' : 's'} to look at` : 'Before you export'),
      h('ul', {}, items.map((i) => h('li', { class: 'check-' + i.level }, h('span', { class: 'check-mark', 'aria-hidden': 'true' }, i.level === 'ok' ? '✓' : i.level === 'warn' ? '!' : 'i'), i.text))),
      warns && easyExport === 'print' ? btn('Review print checks', () => switchMode('advanced')) : null);
  }
  function readyView(r: NonNullable<typeof ready>): HTMLElement {
    const steps = nextSteps(r.kind, destinationById(r.dest), r.print);
    const title = EASY_EXPORTS.find((k) => k.id === r.kind)!.title;
    const view = h('section', { class: 'export-ready', 'data-export-view': 'ready', 'aria-labelledby': 'export-ready-title' },
      exportArt(r.kind),
      h('h3', { id: 'export-ready-title', tabindex: -1 }, '✓ Ready'),
      h('p', {}, `${title} saved to your downloads.`),
      h('p', { class: 'export-ready-file' }, h('code', {}, r.file), h('span', {}, formatBytes(r.size))),
      h('h4', {}, 'What to do next'),
      h('ol', {}, steps.map((s) => h('li', {}, s))),
      h('div', { class: 'xd-end' },
        btn('Export something else', () => { ready = null; progress.textContent = ''; render(); body.querySelector<HTMLElement>('[data-export-kind][aria-checked="true"]')?.focus(); })));
    return view;
  }

  function easyTab(): HTMLElement {
    if (ready) return readyView(ready);
    const controls = h('div', { class: 'export-app-fields' });
    const range = easyExport === 'pdf' || easyExport === 'publishing' ? publishing
      : easyExport === 'drawing' ? psd : easyExport === 'scroll' ? scroll.range
      : easyExport === 'website' ? site.range : null;
    if (range) {
      const scope = range.from === 1 && range.to === book!.pages.length ? 'all'
        : range.from === currentPage && range.to === currentPage ? 'current' : 'custom';
      controls.append(select('Pages', [['all', `All ${book!.pages.length} pages`], ['current', `Current page (${currentPage})`], ['custom', 'Custom range…']], scope, (v) => {
        if (v === 'custom') { switchMode('advanced'); return; }
        range.from = v === 'all' ? 1 : currentPage;
        range.to = v === 'all' ? book!.pages.length : currentPage;
        render();
      }));
    }
    let description = '', filename = '', label = 'Download', blocked = false;
    let make: (() => Promise<Blob>) | null = null;
    let pageIndex = Math.min(range?.from ?? currentPage, range?.to ?? currentPage) - 1;
    const progressTo = (message: string) => (progress.textContent = message);
    switch (easyExport) {
      case 'pdf':
      case 'publishing': {
        const options = { ...publishing };
        const p = publishingPlan(book!, options, options.dpi);
        const format = easyExport === 'pdf' ? 'pdf' : 'package';
        blocked = p.tooLarge || !p.pages.length;
        filename = format === 'pdf' ? p.pdfFile : p.packageFile;
        label = format === 'pdf' ? 'Download PDF' : 'Download publishing ZIP';
        description = `${p.pages.length} page${p.pages.length === 1 ? '' : 's'} · ${options.dpi} dpi · original page sizes. ` + (format === 'pdf'
          ? 'One PDF in reading order, ready to share. Pages are rendered images.'
          : 'A multipage PDF, one layered PSD per page, and original lettering text. Artwork layers are editable; lettering and vector art are pixels.');
        if (p.tooLarge) description += ' This size exceeds browser limits. Choose a lower resolution in Advanced.';
        make = () => exportPublishing(studio, options, options.dpi, format, progressTo);
        break;
      }
      case 'image': {
        const input = h('input', { type: 'number', min: 1, max: book!.pages.length, value: web.page, 'aria-label': 'Page to export' });
        input.addEventListener('change', () => { web.page = Math.max(1, Math.min(book!.pages.length, Math.round(input.valueAsNumber || currentPage))); render(); });
        controls.append(h('label', { class: 'field' }, 'Page', input));
        const options = { ...web }, page = book!.pages[options.page - 1]!;
        const size = webSize(page, options.width);
        pageIndex = options.page - 1;
        blocked = size.tooLarge;
        filename = pageFileStem(page, options.page, name) + '.' + formatInfo(options.format).ext;
        label = 'Download image';
        description = `Page ${options.page} · ${size.width} × ${size.height} px · ${formatInfo(options.format).short}. Finished artwork and lettering, ready to share.`;
        if (blocked) description += ' Too large for the browser. Choose a smaller width in Advanced.';
        make = () => exportWebImage(studio, page, options.width, options.format, options.quality);
        break;
      }
      case 'drawing': {
        controls.append(select<PsdMode>('Include', [['art', 'Existing artwork'], ['template', 'Blank drawing template']], psd.mode, (v) => { psd.mode = v; render(); }));
        const options = { ...psd }, p = psdPlan(book!, options, options.mode, options.dpi, name);
        blocked = p.tooLarge || !p.pages.length;
        filename = p.file;
        label = p.pages.length > 1 ? 'Download PSDs in ZIP' : 'Download layered PSD';
        description = `${p.pagesLabel} · ${options.dpi} dpi. ${options.mode === 'template' ? 'Blank drawing layers inside each panel, with borders and lettering.' : 'Separate artwork layers for continuing in another drawing app.'} Lettering is pixels.`;
        if (blocked) description += ' Choose a lower resolution in Advanced.';
        make = () => exportPsd(studio, options, options.mode, options.dpi, progressTo);
        break;
      }
      case 'print': {
        controls.append(select<PrintMode>('Print for', PRINT_MODES.map((m) => [m.id, m.title]), pr.mode, (v) => { pr.mode = v; render(); }));
        if (pr.mode === 'booklet' || pr.mode === 'minizine') controls.append(select<Paper>('Paper', [['letter', 'Letter'], ['a4', 'A4']], pr.paper, (v) => { pr.paper = v; render(); }));
        const options = { ...pr }, plan = planPrint(book!, options.mode);
        filename = `${name}-${options.mode === 'shop' ? 'print' : options.mode === 'pod' ? 'interior' : options.mode}.pdf`;
        label = 'Download print PDF';
        description = `${PRINT_MODES.find((m) => m.id === options.mode)!.body} ${options.dpi} dpi. ${plan.message}`;
        make = () => exportPrintPdf(studio, options, progressTo);
        pageIndex = 0;
        break;
      }
      case 'scroll':
        description = `${Math.abs(scroll.range.to - scroll.range.from) + 1} pages · ${scroll.width} px wide. A ZIP of numbered images for vertical scrolling. Advanced has spacing, slice sizes and page-break artwork.`;
        filename = `${name}-scroll.zip`;
        label = 'Download scrolling comic';
        break;
      case 'website': {
        controls.append(select('Reading style', [['pages', 'Turn pages'], ['scroll', 'Scroll down']], site.mode, (v) => { site.mode = v; render(); }));
        const options = { ...site, range: { ...site.range } };
        filename = `${name}-website.zip`;
        label = 'Download website';
        description = `${Math.abs(site.range.to - site.range.from) + 1} pages · ${site.width} px wide. A working reader in a ZIP, with hosting instructions. Downloading does not publish it online.`;
        make = () => exportSite(studio, options, progressTo);
        break;
      }
      case 'cbz':
        filename = `${name}.cbz`;
        label = 'Download comic archive';
        description = `All ${book!.pages.length} pages at ${book!.dpi} dpi, with comic-reader metadata.`;
        make = () => exportCbz(studio, progressTo);
        pageIndex = 0;
        break;
      case 'backup':
        filename = `${name}.inkflo`;
        label = 'Download editable book';
        description = 'Your complete book, with artwork, script and editable lettering. Keep this file safe, or open it in Inkflo on another device.';
        make = () => studio.exportInkflo();
        pageIndex = 0;
        break;
    }
    const finish = (file: string) => (blob: Blob) => {
      ready = { file, size: blob.size, kind: easyExport, dest: destination, print: pr.mode };
      render();
      body.querySelector<HTMLElement>('#export-ready-title')?.focus();
    };
    const go = btn(label, () => {
      if (easyExport === 'scroll') downloadScroll('zip', finish(filename));
      else if (make) void run(label, make, filename, undefined, finish(filename));
    }, true);
    go.disabled = exporting || blocked;
    const preview = h('div', { class: 'export-previews', 'aria-label': 'Export preview' });
    // a multi-page export shows its first few pages, so "All 2 pages" doesn't look like one
    const whole = easyExport === 'cbz' || easyExport === 'print';
    const from = range ? Math.min(range.from, range.to) - 1 : whole ? 0 : pageIndex;
    const to = range ? Math.max(range.from, range.to) - 1 : whole ? book!.pages.length - 1 : pageIndex;
    const shown = Array.from({ length: Math.min(3, to - from + 1) }, (_, i) => from + i);
    if (easyExport !== 'backup') void Promise.all(shown.map((i) => thumb(i, 'all', { art: easyExport !== 'drawing' || psd.mode === 'art' }))).then((canvases) => {
      if (!preview.isConnected) return;
      preview.replaceChildren(...canvases.map((canvas, n) => h('figure', {}, canvas, h('figcaption', {}, 'Page ' + (shown[n]! + 1)))),
        ...(to - from + 1 > shown.length ? [h('p', { class: 'note' }, `+ ${to - from + 1 - shown.length} more`)] : []));
    }, () => {});
    return h('div', { class: 'stack', 'data-export-view': 'easy' },
      h('h3', {}, 'What would you like to export?'),
      destinationPicker(),
      exportCards(),
      controls.childElementCount ? controls : null,
      h('p', { class: blocked ? 'warnline' : 'note', 'aria-live': 'polite' }, description),
      checklistView(Array.from({ length: to - from + 1 }, (_, i) => from + i)),
      preview,
      h('p', { class: 'note' }, 'File: ', h('code', {}, filename)),
      h('div', { class: 'xd-end' }, go),
      h('p', { class: 'note' }, 'Advanced offers page ranges, resolution, formats and production options.'));
  }

  const modal = openModal<'close' | 'closed'>({
    title: `Export “${book.title}”`, className: 'exportcenter', ariaLabel: 'Export center', cancelId: 'close', actions: [{ id: 'close', label: 'Close' }],
    onClose: () => { for (const image of breakImages.values()) image.close(); breakImages.clear(); },
  });
  const body = modal.content;
  function render(): void {
    const tabs = seg<Tab>([{ id: 'print', label: 'Print it' }, { id: 'files', label: 'Export files' }, { id: 'scroll', label: 'Vertical scroll' }, { id: 'web', label: 'Website' }, { id: 'apps', label: 'Export for drawing' }, { id: 'publishing', label: 'Publishing' }], tab, (v) => { tab = v; progress.textContent = ''; render(); }, 'Export center');
    tabs.style.flexWrap = 'wrap';
    tabs.style.flex = 'none';
    const modeToggle = seg<ExportMode>([{ id: 'easy', label: 'Easy' }, { id: 'advanced', label: 'Advanced' }], mode, switchMode, 'Export options');
    body.replaceChildren(
      modeToggle,
      ...(mode === 'advanced' ? [tabs] : []),
      mode === 'easy' ? easyTab() : tab === 'print' ? printTab() : tab === 'apps' ? appsTab() : tab === 'publishing' ? publishingTab() : tab === 'scroll' ? scrollTab() : tab === 'web' ? webTab() : filesTab(),
      progress,
    );
  }

  render();
  void Promise.all(book.pages.map((p) => textFontsReady(p.texts))).then(() => {
    if (!modal.closed && !exporting) render();
  });
}
