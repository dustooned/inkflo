/**
 * Import pages: PDF, PSD and images become pages, into the open book or as a new book. The work is
 * in io/pageimport.ts; this is the dialog around it. Nothing changes until Import finishes: every
 * page is decoded and encoded first, then added in one undo step (or one new library entry).
 */
import type { Studio } from '../app/studio';
import { assetKey } from '../io/capture';
import { encodePng, makeCanvas } from '../io/canvasops';
import { importSelection, MAX_IMPORT_PAGES, type ImportOptions } from '../io/importplan';
import { importPreview, materializeImport, openImportSource, releaseImportArt, type ImportedPage, type ImportSource } from '../io/pageimport';
import { h } from './dom';
import { openModal } from './modal';

export const IMPORT_ACCEPT = '.pdf,.psd,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp';

export interface PageImportTarget {
  /** Add to the open book at this page index. Without it, the pages become a new book. */
  at?: number;
  /** Library bin for a new book. */
  folder?: string | null;
  done(result: { bookId: string; firstPageId: string }): void;
}

interface Picked { source: ImportSource; pages: number[]; field: HTMLInputElement | null; problem: HTMLElement }

const aborted = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function openPageImport(studio: Studio, target: PageImportTarget): void {
  const book = target.at === undefined ? null : studio.book;
  if (target.at !== undefined && !book) return;
  const destination = book?.pages.at(-1);

  const files = h('input', { type: 'file', accept: IMPORT_ACCEPT, multiple: true, 'aria-label': 'Files to import' });
  const password = h('input', { type: 'password', autocomplete: 'off', 'aria-label': 'PDF password (only for locked PDFs)' });
  const readBtn = h('button', { class: 'btn', type: 'button' }, 'Read files');
  const list = h('div', { class: 'stack' });
  const settings = h('div', { class: 'stack', hidden: true });
  const status = h('p', { class: 'note', role: 'status', 'aria-live': 'polite' });
  const preview = h('div', { class: 'page-import-preview', hidden: true });

  const options: ImportOptions = {
    dpi: book?.dpi ?? 300,
    sourceDpi: 300,
    size: book ? 'book' : 'source',
    bookWidth: destination?.widthIn ?? 6.625,
    bookHeight: destination?.heightIn ?? 10.187,
    fit: 'contain',
    layers: true,
    reduce: true,
  };
  let picked: Picked[] = [];
  let reading: AbortController | null = null;
  let previewing: AbortController | null = null;
  let importing: AbortController | null = null;
  let previewCanvas: HTMLCanvasElement | null = null;
  const title = h('input', { value: 'Imported book', maxlength: 120, 'aria-label': 'Book title' });

  const modal = openModal<'cancel' | 'import'>({
    title: book ? 'Import pages' : 'New book from files',
    ariaLabel: book ? 'Import pages' : 'New book from files',
    className: 'page-import-dialog',
    content: h('div', { class: 'page-import' },
      h('div', { class: 'stack' },
        h('p', { class: 'note flush' }, book
          ? 'Add pages from a PDF, a layered PSD, or PNG, JPEG and WebP images. Each page becomes artwork you can draw over.'
          : 'Make a book from a PDF, a layered PSD, or PNG, JPEG and WebP images. Each page becomes artwork you can draw over.'),
        h('label', { class: 'field' }, 'Files', files),
        h('details', { class: 'note' }, h('summary', {}, 'Locked PDF?'), h('label', { class: 'field' }, 'PDF password', password)),
        h('div', { class: 'spread-links' }, readBtn),
        list, settings, status),
      preview),
    actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'import', label: book ? 'Import pages' : 'Create book', primary: true, run: () => { void runImport(); return false; } }],
    onClose: () => {
      for (const c of [reading, previewing, importing]) c?.abort();
      void closeSources();
      if (previewCanvas) previewCanvas.width = previewCanvas.height = 0;
    },
  });
  const importBtn = modal.buttons.import;
  importBtn.disabled = true;

  async function closeSources(): Promise<void> {
    const old = picked;
    picked = [];
    await Promise.all(old.map((p) => p.source.close().catch(() => {})));
  }

  const total = () => picked.reduce((n, p) => n + p.pages.length, 0);
  function validate(): boolean {
    let ok = picked.length > 0;
    for (const p of picked) {
      if (!p.field) continue;
      try {
        p.pages = importSelection(p.field.value, p.source.count);
        p.problem.hidden = true;
      } catch (e) {
        p.pages = [];
        p.problem.textContent = message(e);
        p.problem.hidden = false;
        ok = false;
      }
    }
    const count = total();
    if (!count) ok = false;
    if (count > MAX_IMPORT_PAGES) {
      status.textContent = `Import up to ${MAX_IMPORT_PAGES} pages at a time (${count} chosen).`;
      ok = false;
    } else if (!importing) status.textContent = count ? `${count} page${count === 1 ? '' : 's'} to import.` : '';
    importBtn.disabled = !ok || !!importing;
    return ok;
  }

  readBtn.addEventListener('click', () => void read());
  async function read(): Promise<void> {
    const chosen = [...(files.files ?? [])];
    if (!chosen.length) { status.textContent = 'Choose one or more files first.'; return; }
    reading?.abort();
    const controller = (reading = new AbortController());
    await closeSources();
    list.replaceChildren();
    settings.hidden = true;
    preview.hidden = true;
    importBtn.disabled = true;
    status.textContent = 'Reading…';
    const next: Picked[] = [];
    try {
      for (const file of chosen) {
        const source = await openImportSource(file, password.value, controller.signal);
        const several = source.count > 1;
        const field = several ? h('input', { value: `1-${Math.min(source.count, MAX_IMPORT_PAGES)}`, 'aria-label': `Pages to import from ${file.name}` }) : null;
        const problem = h('p', { class: 'warnline', role: 'alert', hidden: true });
        field?.addEventListener('input', () => { validate(); schedulePreview(); });
        next.push({ source, pages: several ? [] : [0], field, problem });
        list.append(h('div', { class: 'page-import-file' },
          h('b', {}, file.name),
          h('p', { class: 'note flush' }, `${source.kind.toUpperCase()} · ${source.count} page${several ? 's' : ''}${source.layered ? ' · layered' : ''}`),
          field ? h('label', { class: 'field' }, 'Pages (for example 1-3, 7)', field) : null,
          problem,
          source.warnings.length ? h('ul', { class: 'note' }, source.warnings.map((w) => h('li', {}, w))) : null));
      }
    } catch (e) {
      for (const p of next) void p.source.close().catch(() => {});
      if (!aborted(e)) status.textContent = message(e);
      return;
    } finally {
      if (reading === controller) reading = null;
    }
    if (controller.signal.aborted || modal.closed) { for (const p of next) void p.source.close().catch(() => {}); return; }
    picked = next;
    if (!book) title.value = chosen[0]!.name.replace(/\.[^.]+$/, '').trim().slice(0, 120) || 'Imported book';
    renderSettings();
    validate();
    schedulePreview();
  }

  function renderSettings(): void {
    const select = <T extends string | number>(label: string, choices: [T, string][], value: T, set: (v: T) => void) => {
      const s = h('select', { 'aria-label': label }, choices.map(([v, l]) => h('option', { value: String(v), selected: v === value }, l)));
      s.addEventListener('change', () => { set((typeof value === 'number' ? Number(s.value) : s.value) as T); renderSettings(); schedulePreview(); });
      return h('label', { class: 'field' }, label, s);
    };
    const check = (label: string, value: boolean, set: (v: boolean) => void) => {
      const c = h('input', { type: 'checkbox', checked: value });
      c.addEventListener('change', () => { set(c.checked); schedulePreview(); });
      return h('label', { class: 'mini' }, c, label);
    };
    const sourceDpi = h('input', { type: 'number', min: 36, max: 2400, step: 1, value: options.sourceDpi, 'aria-label': 'Image resolution (dpi)' });
    sourceDpi.addEventListener('change', () => {
      const v = Math.round(sourceDpi.valueAsNumber);
      options.sourceDpi = Number.isFinite(v) ? Math.max(36, Math.min(2400, v)) : 300;
      sourceDpi.value = String(options.sourceDpi);
      schedulePreview();
    });
    const images = picked.some((p) => p.source.kind !== 'pdf');
    const layered = picked.some((p) => p.source.layered);
    settings.replaceChildren(...[
      book ? null : h('label', { class: 'field' }, 'Book title', title),
      h('div', { class: 'export-app-fields' },
        book ? select<ImportOptions['size']>('Page size', [['book', `This book (${options.bookWidth.toFixed(2)} × ${options.bookHeight.toFixed(2)} in)`], ['source', 'Each file’s own size']], options.size, (v) => (options.size = v)) : null,
        book && options.size === 'book' ? select<ImportOptions['fit']>('Fit', [['contain', 'Fit inside (keep all the art)'], ['cover', 'Fill the page (crop the edges)']], options.fit, (v) => (options.fit = v)) : null,
        book ? null : select<number>('Resolution', [[150, '150 dpi'], [300, '300 dpi'], [600, '600 dpi']], options.dpi, (v) => (options.dpi = v)),
        images ? h('label', { class: 'field' }, 'Image dpi (files without a saved size)', sourceDpi) : null),
      book ? h('p', { class: 'note flush' }, `Pages use this book’s resolution, ${book.dpi} dpi.`) : null,
      layered ? check('Keep PSD layers', options.layers, (v) => (options.layers = v)) : null,
      check('Reduce oversized artwork instead of stopping', options.reduce, (v) => (options.reduce = v)),
    ].filter((x): x is NonNullable<typeof x> => !!x));
    settings.hidden = false;
  }

  let previewTimer = 0;
  function schedulePreview(): void {
    clearTimeout(previewTimer);
    previewTimer = window.setTimeout(() => void refreshPreview(), 200);
  }
  async function refreshPreview(): Promise<void> {
    previewing?.abort();
    const first = picked.find((p) => p.pages.length);
    if (!first || modal.closed) { preview.hidden = true; return; }
    const controller = (previewing = new AbortController());
    preview.hidden = false;
    preview.replaceChildren(h('p', { class: 'note' }, 'Preparing preview…'));
    try {
      const { canvas, geometry } = await importPreview(first.source, first.pages[0]!, { ...options }, controller.signal);
      if (controller.signal.aborted || modal.closed) { canvas.width = canvas.height = 0; return; }
      if (previewCanvas) previewCanvas.width = previewCanvas.height = 0;
      previewCanvas = canvas;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Preview of the first imported page');
      preview.replaceChildren(...[canvas,
        h('p', { class: 'note' }, `${geometry.width.toFixed(2)} × ${geometry.height.toFixed(2)} in · art ${geometry.rasterWidth} × ${geometry.rasterHeight} px`),
        geometry.reduced ? h('p', { class: options.reduce ? 'note' : 'warnline' }, options.reduce
          ? `Reduced from ${geometry.requestedW} × ${geometry.requestedH} px to stay within the browser’s limits.`
          : `This needs ${geometry.requestedW} × ${geometry.requestedH} px. Turn on Reduce oversized artwork or choose a lower resolution.`) : null,
      ].filter((x): x is NonNullable<typeof x> => !!x));
    } catch (e) {
      if (!aborted(e) && !controller.signal.aborted) preview.replaceChildren(h('p', { class: 'warnline' }, message(e)));
    } finally {
      if (previewing === controller) previewing = null;
    }
  }

  async function runImport(): Promise<void> {
    if (importing || !validate()) return;
    const controller = (importing = new AbortController());
    const { signal } = controller;
    importBtn.disabled = true;
    readBtn.disabled = true;
    files.disabled = true;
    const items: ImportedPage[] = [];
    const bytes = new Map<string, Uint8Array>();
    const count = total();
    const opts = { ...options };
    try {
      let n = 0;
      for (const p of picked) {
        for (const index of p.pages) {
          status.textContent = `Preparing page ${++n} of ${count}…`;
          const keys: Record<string, string> = {};
          const prepared = await materializeImport(p.source, index, opts, signal, async (layer, canvas) => {
            const data = await encodePng(canvas);
            const key = assetKey(data);
            bytes.set(key, data);
            keys[layer.id] = key;
          });
          releaseImportArt(prepared.art);
          items.push({ page: prepared.page, keys });
          await new Promise<void>((r) => setTimeout(r, 0));
        }
      }
      if (signal.aborted) return;
      status.textContent = 'Saving…';
      let result: { bookId: string; firstPageId: string };
      if (book) {
        await studio.addImportedPages(items, bytes, target.at!, book);
        result = { bookId: book.id, firstPageId: items[0]!.page.id };
      } else {
        const cover = previewCanvas ? await encodePng(coverOf(previewCanvas)) : undefined;
        result = { bookId: await studio.createImportedBook(title.value.trim() || 'Imported book', opts.dpi, items, bytes, target.folder ?? null, cover), firstPageId: items[0]!.page.id };
      }
      modal.close('import');
      target.done(result);
    } catch (e) {
      if (!aborted(e) && !modal.closed) status.textContent = `Import stopped: ${message(e)} Nothing was added.`;
    } finally {
      importing = null;
      readBtn.disabled = false;
      files.disabled = false;
      if (!modal.closed) validate();
    }
  }
}

/** The library card's picture: the preview, small. */
function coverOf(source: HTMLCanvasElement): HTMLCanvasElement {
  const k = Math.min(1, 240 / source.width, 360 / source.height);
  const c = makeCanvas(Math.max(1, Math.round(source.width * k)), Math.max(1, Math.round(source.height * k)));
  c.getContext('2d')!.drawImage(source, 0, 0, c.width, c.height);
  return c;
}
