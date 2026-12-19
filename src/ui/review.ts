import type { Studio } from '../app/studio';
import { sheetOf, type Page, type Stage } from '../doc/model';
import { derivePanels, panelAt } from '../geom/carve';
import { centreIn, readingOrderIssues } from '../geom/lettering';
import { printOf, readerSpreads } from '../geom/printkinds';
import { readingTrack, reviewValues, type ValueMode } from '../geom/review';
import { renderPage } from '../render/page';
import { lettersReady } from '../render/fonts';
import { h, slider } from './dom';
import { openModal } from './modal';

type ReviewView = 'page' | 'spread' | 'phone' | 'panel' | 'dialogue' | 'contact';
export function openReview(studio: Studio, active: Page | undefined, stage: Stage, go: (hash: string) => void): void {
  const book = studio.book;
  if (!book?.pages.length) return;
  const rtl = printOf(book).rtl;
  let index = Math.max(0, book.pages.indexOf(active ?? book.pages[0]!));
  let view: ReviewView = 'page', values: ValueMode = 'original', threshold = 128, blur = 0, mirrored = false, silent = false, path = false, markers = true;
  let step = 0, revision = 0;
  try {
    const saved = JSON.parse(localStorage.getItem('inkflo.review.v1') ?? '{}');
    if (['original', 'gray', 'two', 'three'].includes(saved.values)) values = saved.values;
    if (Number.isFinite(saved.threshold)) threshold = Math.max(1, Math.min(254, saved.threshold));
    if (Number.isFinite(saved.blur)) blur = Math.max(0, Math.min(12, saved.blur));
    mirrored = saved.mirrored === true; path = saved.path === true; markers = saved.markers !== false;
  } catch { /* Device preferences are optional in private browsing. */ }
  let pinned: HTMLCanvasElement | null = null;
  // Bounded, low-resolution renderer cache, never a full-book image allocation.
  const cache = new Map<string, HTMLCanvasElement>();
  const viewport = h('div', { class: 'review-viewport' });
  const status = h('p', { class: 'note', role: 'status', 'aria-live': 'polite' });
  const caption = h('p', { class: 'note review-caption' });
  const controls = h('div', { class: 'review-controls' });
  function select<T extends string>(label: string, choices: [T, string][], current: T, on: (v: T) => void): HTMLElement {
    const el = h('select', { 'aria-label': label }, choices.map(([id, text]) => h('option', { value: id, selected: current === id }, text)));
    el.addEventListener('change', () => { on(el.value as T); void draw(); });
    return h('label', { class: 'field' }, label, el);
  }
  function toggle(label: string, initial: boolean, on: (v: boolean) => void): HTMLElement {
    const input = h('input', { type: 'checkbox', checked: initial });
    input.addEventListener('change', () => { on(input.checked); void draw(); });
    return h('label', { class: 'mini' }, input, label);
  }
  const previous = h('button', { class: 'btn', type: 'button', onclick: () => turn(-1) }, 'Previous');
  const next = h('button', { class: 'btn', type: 'button', onclick: () => turn(1) }, 'Next');
  const reset = () => { step = 0; viewport.scrollTop = 0; };
  controls.append(select<ReviewView>('View', [['page', 'Page turn'], ['spread', 'Print spread'], ['phone', 'Phone viewport'], ['panel', 'Panel rehearsal'], ['dialogue', 'Dialogue rehearsal'], ['contact', 'Chapter thumbnails']], view, (v) => { view = v; reset(); }),
    select<ValueMode>('Values', [['original', 'Original'], ['gray', 'Grayscale'], ['two', 'Two values'], ['three', 'Three values']], values, (v) => values = v),
    slider('Value threshold', 1, 254, 1, threshold, String, (v) => { threshold = v; void draw(); }),
    slider('Squint blur', 0, 12, .5, blur, (v) => v + ' px', (v) => { blur = v; void draw(); }),
    toggle('Hide dialogue', silent, (v) => silent = v), toggle('Reading path', path, (v) => path = v), toggle('Staging markers', markers, (v) => markers = v), toggle('Mirror', mirrored, (v) => mirrored = v));
  const modal = openModal({ title: 'Comic review', className: 'review-dialog', contentClass: 'stack',
    detail: h('p', { class: 'note' }, 'Preview only. Page turns conceal future pages; print spreads show both sides. Panel rehearsal deliberately changes normal print visibility.'),
    content: [controls, h('div', { class: 'row' }, previous, next,
      h('button', { class: 'btn', type: 'button', onclick: () => {
        const source = viewport.querySelector('canvas');
        if (!source) return;
        pinned = h('canvas', { 'aria-label': 'Pinned comparison' }); pinned.width = source.width; pinned.height = source.height; pinned.getContext('2d')!.drawImage(source, 0, 0); void draw();
      } }, 'Pin comparison'), h('button', { class: 'btn', type: 'button', onclick: () => { pinned = null; void draw(); } }, 'Clear comparison'),
      h('button', { class: 'btn', type: 'button', onclick: () => { modal.close(); go(`#desk/${book.id}/${book.pages[index]!.id}/${stage}`); } }, 'Open current page')), status, viewport, caption],
    actions: [{ id: 'close', label: 'Close' }], onClose: () => { revision++; cache.clear(); } });
  const spreads = readerSpreads(book.pages.length, rtl);
  function turn(delta: number): void {
    const pg = book!.pages[index]!, panels = derivePanels(pg);
    const count = view === 'panel' ? panels.length : view === 'dialogue' ? readingTrack(pg, panels, rtl).length + 1 : 1;
    if (step + delta >= 0 && step + delta < count) step += delta;
    else {
      if (view === 'spread') {
        const i = spreads.findIndex((pair) => pair.includes(index));
        const pair = spreads[i + delta];
        if (!pair) return;
        index = Math.min(...pair.filter((n): n is number => n !== null));
      } else index = Math.max(0, Math.min(book!.pages.length - 1, index + delta * (view === 'contact' ? 12 : 1)));
      reset();
    }
    void draw();
  }
  modal.dialog.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).matches('input,select,textarea')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); turn((e.key === 'ArrowRight' ? 1 : -1) * (rtl ? -1 : 1)); }
  });
  async function preview(pg: Page, small: boolean): Promise<HTMLCanvasElement> {
    const dpi = Math.min((small ? 220 : 800) / pg.widthIn, (small ? 360 : 1400) / pg.heightIn);
    const panels = derivePanels(pg), track = readingTrack(pg, panels, rtl);
    const balloons = silent ? [] : view === 'dialogue' ? track.slice(0, step) : pg.balloons;
    const key = [pg.id, pg.updatedAt, small, silent, view === 'dialogue' ? step : 'all'].join(':');
    let base = cache.get(key);
    if (!base) {
      base = h('canvas'); base.width = Math.max(1, Math.round(pg.widthIn * dpi)); base.height = Math.max(1, Math.round(pg.heightIn * dpi));
      const art = studio.ensureArt(pg);
      try {
        await studio.residency.pin(art); await lettersReady(balloons.map((l) => l.cap));
        renderPage(base.getContext('2d')!, { ...pg, balloons }, art, { scale: dpi, printOnly: true, balloons: !silent, sheet: sheetOf(book!) });
      } finally { studio.residency.unpin(art); }
      if (cache.size >= 8) cache.delete(cache.keys().next().value!);
      if (!modal.closed) cache.set(key, base);
    }
    const canvas = h('canvas', { role: 'img', 'aria-label': `Page ${book!.pages.indexOf(pg) + 1}, ${values}${silent ? ', dialogue hidden' : ''}` });
    canvas.width = base.width; canvas.height = base.height;
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    g.save();
    if (mirrored) { g.translate(canvas.width, 0); g.scale(-1, 1); }
    if (view === 'panel' && panels[step]) {
      g.beginPath(); panels[step]!.pts.forEach((p, i) => i ? g.lineTo(p.x * dpi, p.y * dpi) : g.moveTo(p.x * dpi, p.y * dpi)); g.closePath(); g.clip();
    }
    // Quantize first, then blur into a separate canvas to avoid self-draw ambiguity.
    const work = h('canvas'); work.width = base.width; work.height = base.height;
    const w = work.getContext('2d', { willReadFrequently: true })!; w.drawImage(base, 0, 0);
    if (values !== 'original') { const pixels = w.getImageData(0, 0, work.width, work.height); reviewValues(pixels.data, values, threshold); w.putImageData(pixels, 0, 0); }
    g.filter = blur ? `blur(${blur * canvas.width / 800}px)` : 'none'; g.drawImage(work, 0, 0); g.filter = 'none'; g.restore();
    g.save(); if (mirrored) { g.translate(canvas.width, 0); g.scale(-1, 1); }
    const badge = (x: number, y: number, label: string, color: string) => {
      g.fillStyle = color; g.beginPath(); g.arc(x * dpi, y * dpi, small ? 6 : 11, 0, Math.PI * 2); g.fill(); g.fillStyle = 'white'; g.font = `${small ? 8 : 12}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.save(); g.translate(x * dpi, y * dpi); if (mirrored) g.scale(-1, 1); g.fillText(label, 0, 0); g.restore();
    };
    const visiblePanels = view === 'panel' ? panels.filter((_, i) => i === step) : panels;
    if (path) {
      const points = (silent ? [] : view === 'dialogue' ? track.slice(0, step) : track).map(centreIn).filter((p) => view !== 'panel' || panelAt(panels, p)?.index === step);
      g.strokeStyle = '#1676b8'; g.lineWidth = 2; g.beginPath(); points.forEach((p, i) => i ? g.lineTo(p.x * dpi, p.y * dpi) : g.moveTo(p.x * dpi, p.y * dpi)); g.stroke();
      if (view !== 'panel') points.forEach((p, i) => badge(p.x, p.y, String(i + 1), '#1676b8'));
      visiblePanels.forEach((p) => badge(p.centroid.x, p.centroid.y, 'P' + (p.index + 1), '#96522c'));
    }
    if (markers) visiblePanels.forEach((p) => {
      const s = pg.beats[p.index]?.staging;
      for (const key of ['entry', 'exit'] as const) { const at = s?.[key]; if (at) badge(p.bbox.x0 + at.x * (p.bbox.x1 - p.bbox.x0), p.bbox.y0 + at.y * (p.bbox.y1 - p.bbox.y0), key === 'entry' ? 'E' : 'X', '#68439c'); }
    });
    g.restore(); return canvas;
  }
  async function draw(): Promise<void> {
    try { localStorage.setItem('inkflo.review.v1', JSON.stringify({ values, threshold, blur, mirrored, path, markers })); } catch { /* Session still works. */ }
    const token = ++revision, pg = book!.pages[index]!;
    viewport.setAttribute('aria-busy', 'true');
    previous.disabled = index === 0 && step === 0;
    const count = view === 'panel' ? derivePanels(pg).length : view === 'dialogue' ? pg.balloons.length + 1 : 1;
    next.disabled = index === book!.pages.length - 1 && step >= count - 1;
    status.textContent = (view === 'contact' ? `Pages ${index + 1}–${Math.min(index + 12, book!.pages.length)} of ${book!.pages.length}` : `Page ${index + 1} of ${book!.pages.length}`) + (view === 'panel' ? ` · panel ${step + 1} of ${count}` : view === 'dialogue' ? ` · ${step} of ${pg.balloons.length} balloons` : '');
    caption.textContent = [path ? 'Blue: expected balloon order; brown: panel order. This is a guide, not eye tracking.' : '', ...readingOrderIssues(pg, derivePanels(pg), rtl).map((i) => i.message),
      ...pg.beats.flatMap((b, i) => b.staging ? [`Panel ${i + 1}: ${[b.staging.scene, b.staging.acting, b.staging.facing, b.staging.crossing ? 'intentional axis crossing' : ''].filter(Boolean).join(' · ')}`] : [])].filter(Boolean).join(' ');
    try {
      const root = h('div', { class: `review-pages ${view === 'contact' ? 'review-contact' : ''} ${view === 'phone' ? 'review-phone' : ''}` });
      let pages = [pg];
      if (view === 'spread') pages = (spreads.find((pair) => pair.includes(index)) ?? []).map((n) => n === null ? null : book!.pages[n]!).filter((p): p is Page => p !== null);
      if (view === 'contact') pages = book!.pages.slice(index, index + 12);
      for (const p of pages) {
        if (token !== revision || modal.closed) return;
        const c = await preview(p, view === 'contact');
        if (token !== revision || modal.closed) return;
        root.append(h('figure', {}, c, h('figcaption', {}, 'Page ' + (book!.pages.indexOf(p) + 1))));
      }
      if (pinned) root.append(h('figure', { class: 'review-pinned' }, pinned, h('figcaption', {}, 'Pinned comparison')));
      if (token === revision && !modal.closed) viewport.replaceChildren(root);
    } catch (e) { if (token === revision && !modal.closed) viewport.replaceChildren(h('p', { role: 'alert' }, e instanceof Error ? e.message : String(e))); }
    finally { if (token === revision) viewport.setAttribute('aria-busy', 'false'); }
  }
  void draw();
}
