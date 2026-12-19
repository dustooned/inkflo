import { openTextFrame, printChecks } from '../printchecks';
import { BINDING_LABEL, checkCount, kindById, markOffsetIn, PRINT_KINDS, printOf, specFor, spineWidth, type BlankPlace, type Binding, type KindGroup } from '../../geom/printkinds';
import { renderPagePng } from '../../io/exports';
import { sheetOf, type PagePrint } from '../../doc/model';
import type { DeskCtx, DeskMode } from '../desk';
import { openExport } from '../exportdialog';
import { confirmDialog, download, h, seg, toast } from '../dom';
import { icon } from '../icons';
import { bookFileStem, pageFileStem } from '../../io/publication';
import { sizePicker } from '../sizepicker';

const inch = (v: number) => `${Math.round(v * 1000) / 1000}″`;
const mmOf = (v: number) => `${Math.round(v * 25.4 * 10) / 10} mm`;
const size = (w: number, h: number) => `${inch(w)} × ${inch(h)}`;
const SVG = 'http://www.w3.org/2000/svg';

/** The colour key beside a setting: the same dash and colour as its guide on the page. */
const GUIDE_KEY: Record<string, string> = { Bleed: 'bleed', 'Safe area': 'safe', 'Crop gap': 'ditch' };

/**
 * A small labelled drawing of the print frame: bleed, trim, safe area and crop marks. Not to
 * scale (an eighth of an inch would be one pixel); it names what each number in the list moves.
 */
function frameDiagram(bleed: number, safe: number, ditch: number): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 240 132');
  svg.setAttribute('class', 'print-frame-diagram');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Print frame, not to scale: bleed ${inch(bleed)} outside the trim, safe area ${inch(safe)} inside it, crop gap ${inch(ditch)}.`);
  const el = (tag: string, a: Record<string, string | number>, text?: string) => {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(a)) n.setAttribute(k, String(v));
    if (text) n.textContent = text;
    svg.append(n);
    return n;
  };
  // the page (trim) and its frame, laid out left; labels on the right with leader lines
  const x = 30, y = 22, w = 66, h = 92, B = bleed > 0 ? 7 : 0, S = safe > 0 ? 10 : 0, G = ditch > 0 ? 6 : 0;
  el('rect', { x: x - B, y: y - B, width: w + 2 * B, height: h + 2 * B, fill: '#c4523d', 'fill-opacity': 0.14, stroke: '#c4523d', 'stroke-width': 1.4, 'stroke-dasharray': '4 3' });
  el('rect', { x, y, width: w, height: h, fill: '#fbf8f1', stroke: 'currentColor', 'stroke-width': 1.2 });
  if (S) el('rect', { x: x + S, y: y + S, width: w - 2 * S, height: h - 2 * S, fill: 'none', stroke: '#4f8a49', 'stroke-width': 1.4, 'stroke-dasharray': '4 3' });
  // crop marks: out past the bleed by the crop gap
  const off = B + 3 + G, m = 9;
  let d = '';
  for (const [cx, cy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]] as const) {
    const dx = cx === x ? -1 : 1, dy = cy === y ? -1 : 1;
    d += `M${cx + dx * off} ${cy}h${dx * m}M${cx} ${cy + dy * off}v${dy * m}`;
  }
  el('path', { d, stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linecap': 'round', fill: 'none' });
  const label = (ty: number, tx: number, lx: number, ly: number, text: string, color: string) => {
    el('path', { d: `M${lx} ${ly}L${tx - 6} ${ty - 3}`, stroke: color, 'stroke-width': 0.9, fill: 'none', opacity: 0.8 });
    el('circle', { cx: lx, cy: ly, r: 1.8, fill: color });
    el('text', { x: tx, y: ty }, text);
  };
  const tx = 132;
  label(18, tx, x + w + B, y + 10, `Bleed ${inch(bleed)}`, '#c4523d');
  label(48, tx, x + w, y + 34, 'Trim (page edge)', 'currentColor');
  label(78, tx, x + w - S, y + 58, `Safe area ${inch(safe)}`, '#4f8a49');
  label(108, tx, x + w + off + 2, y + h, `Crop marks, gap ${inch(ditch)}`, 'currentColor');
  return svg;
}

/** Print: the sheet, not the page. Print kind, trim/bleed/safe guides, page count and preflight. */
export function printDesk(ctx: DeskCtx): DeskMode {
  const { studio, page, book, art } = ctx;
  let guides: 'all' | 'none' = 'all';

  async function pickKind(id: string): Promise<void> {
    const kind = kindById(id);
    if (!kind) return;
    const spec = { ...specFor(kind, printOf(book).blanks) };
    const sameSize = book.pages.every((p) => Math.abs(p.widthIn - kind.w) < 1e-3 && Math.abs(p.heightIn - kind.h) < 1e-3);
    if (sameSize) {
      studio.setPrint(spec);
    } else if (studio.blankArt) {
      if (!(await confirmDialog(`Make the pages ${size(kind.w, kind.h)}?`, `${kind.label} pages are ${size(kind.w, kind.h)}. Nothing is drawn yet, so panels and balloons simply scale to the new page. Undo puts it back.`, 'Resize pages'))) return;
      studio.setPrint(spec, { w: kind.w, h: kind.h });
      // the desk holds the old page bitmaps: open it again on the new ones
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      toast(`Pages are now ${size(kind.w, kind.h)}.`);
      return;
    } else {
      const ok = await confirmDialog('Keep the page size?', `${kind.label} pages are ${size(kind.w, kind.h)}, but this book's pages are ${size(page.widthIn, page.heightIn)} and already have art. Resizing drawn pages isn't built yet, so the bleed, safe area and binding change and the page size stays. Print shops and exports scale to fit.`, 'Use the other settings');
      if (!ok) return;
      studio.setPrint(spec);
    }
    ctx.chrome();
    ctx.request();
  }

  /** Apply a typed or preset page size. Pages can only change size while nothing is drawn yet. */
  async function applySize(w: number, h: number, kindId: string | null): Promise<void> {
    const spec = { ...printOf(book), kind: kindId ?? 'custom' };
    if (book.pages.every((p) => Math.abs(p.widthIn - w) < 1e-3 && Math.abs(p.heightIn - h) < 1e-3)) {
      studio.setPrint(spec);
    } else if (studio.blankArt) {
      if (!(await confirmDialog(`Make the pages ${size(w, h)}?`, `Nothing is drawn yet, so panels and balloons simply scale to the new page. Undo puts it back.`, 'Resize pages'))) return;
      studio.setPrint(spec, { w, h });
      // the desk holds the old page bitmaps: open it again on the new ones
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      toast(`Pages are now ${size(w, h)}.`);
      return;
    } else {
      toast(`This book already has drawing, so its pages stay ${size(page.widthIn, page.heightIn)}. To use ${size(w, h)}, start a new book at that size and bring your pages across.`, 6000);
      return;
    }
    ctx.chrome();
    ctx.request();
  }

  const mode: DeskMode = {
    id: 'print',
    tools: [],
    tool: '',
    types: () => ({ pencil: false, reference: false }),
    ctx(bar) {
      const spec = printOf(book, page);
      const groups = new Map<KindGroup, typeof PRINT_KINDS>();
      for (const k of PRINT_KINDS) groups.set(k.group, [...(groups.get(k.group) ?? []), k]);
      const sel = h('select', { 'aria-label': 'Book format' },
        [...groups.entries()].map(([g, ks]) => h('optgroup', { label: g }, ks.map((k) => h('option', { value: k.id, selected: k.id === spec.kind }, `${k.label} · ${size(k.w, k.h)}`)))),
        h('option', { value: 'custom', selected: !kindById(spec.kind) }, 'Custom'));
      sel.addEventListener('change', () => void pickKind(sel.value));
      bar.append(
        h('label', { class: 'mini' }, 'Book format', sel),
        seg([{ id: 'all', label: 'Show guides', icon: 'eye', hint: 'Black ticks: where the page is trimmed. Red dashes: bleed. Green dashes: safe area.' }, { id: 'none', label: 'Hide guides', icon: 'eyeOff', hint: 'Just the page' }], guides, (v) => { guides = v; ctx.chrome(); ctx.request(); }, 'Guides'),
        h('span', { class: 'hint' }, `${size(page.widthIn, page.heightIn)} trim · ${inch(spec.bleed)} bleed · ${inch(spec.safe)} safe · ${BINDING_LABEL[spec.binding]}${spec.rtl ? ' · right to left' : ''}${page.print ? ' · this page has its own settings' : ''}`),
      );
    },
    inspector(el) {
      const spec = printOf(book);
      const kind = kindById(spec.kind);
      const checks = printChecks(book, page);
      const warns = checks.filter((c) => c.level === 'warn').length;
      const count = checkCount(book.pages.length, spec.binding === 'web' ? 'none' : spec.binding);
      const set = (patch: Partial<typeof spec>) => {
        studio.setPrint({ ...spec, ...patch, kind: patch.kind ?? (patch.bleed !== undefined || patch.safe !== undefined || patch.ditch !== undefined || patch.binding ? 'custom' : spec.kind) });
        ctx.chrome();
        ctx.request();
      };
      const num = (label: string, v: number, onSet: (x: number) => void, max: number, note?: string, name = label) => {
        const i = h('input', { type: 'number', min: 0, max, step: 0.025, value: v, 'aria-label': name, class: 'w-76' });
        i.addEventListener('change', () => {
          const x = Number(i.value);
          if (Number.isFinite(x) && x >= 0 && x <= max) onSet(x);
        });
        const key = GUIDE_KEY[label];
        return h('label', { class: 'field' }, h('span', { class: 'field-name' }, key ? h('i', { class: `guide-key ${key}`, 'aria-hidden': 'true' }) : null, label),
          h('span', {}, i, ` in (${mmOf(v)})`), note ? h('small', {}, note) : null);
      };
      const here = printOf(book, page);
      const editPrint = (change: (own: PagePrint) => PagePrint | undefined) => {
        studio.editPage(page, 'Page print settings', ['print'], (p) => { p.print = change(p.print ?? {}); });
        ctx.chrome();
        ctx.request();
      };
      const setHere = (patch: PagePrint) => editPrint((own) => ({ ...own, ...patch }));
      const binding = h('select', { 'aria-label': 'Binding' }, (Object.keys(BINDING_LABEL) as Binding[]).map((b) => h('option', { value: b, selected: b === spec.binding }, BINDING_LABEL[b])));
      binding.addEventListener('change', () => set({ binding: binding.value as Binding }));
      const blanks = h('select', { 'aria-label': 'Blank pages go' },
        ([['end', 'At the end'], ['beforeBack', 'Before the back cover'], ['afterCover', 'After the front cover']] as [BlankPlace, string][]).map(([v, l]) => h('option', { value: v, selected: v === spec.blanks }, l)));
      blanks.addEventListener('change', () => set({ blanks: blanks.value as BlankPlace }));
      const rtl = h('input', { type: 'checkbox', checked: spec.rtl });
      rtl.addEventListener('change', () => set({ rtl: rtl.checked }));
      const sizeBox = sizePicker({ w: page.widthIn, h: page.heightIn, dpi: book.dpi });
      el.append(
        h('div', { class: 'insp-head' }, h('div', { class: 'kick' }, 'Print'), h('div', { class: `ins-title ${warns ? 'has-warn' : 'is-ready'}` }, icon(warns ? 'warn' : 'ok', 18), warns ? `${warns} thing${warns === 1 ? '' : 's'} to fix` : 'Ready to print')),
        h('div', { class: 'sec stack' }, h('h4', {}, 'Page size'), sizeBox.el,
          h('button', { class: 'btn', type: 'button', onclick: () => {
            const v = sizeBox.value();
            if (v.problem) { toast(v.problem, 5000); return; }
            void applySize(v.w, v.h, v.kind);
          } }, 'Apply size')),
        h('div', { class: 'sec stack' }, h('h4', {}, kind ? kind.label : 'Custom print'),
          frameDiagram(spec.bleed, spec.safe, spec.ditch),
          kind ? h('p', { class: 'note' }, `${size(kind.w, kind.h)}. ${kind.note} Suggested ${kind.dpi} dpi (this book: ${book.dpi}). Sizes are common values: always confirm with your printer.`) : null,
          num('Bleed', spec.bleed, (x) => set({ bleed: x }), 1, 'Art that touches the edge should run this far past it. It gets trimmed off.'),
          num('Safe area', spec.safe, (x) => set({ safe: x }), 2, 'Keep words and faces at least this far inside the edge.'),
          num('Crop gap', spec.ditch, (x) => set({ ditch: x }), 0.5, 'Clear space between the trim and the crop marks.'),
          h('label', { class: 'field' }, 'Binding', binding),
          h('label', { class: 'field' }, 'Blank pages go', blanks),
          h('label', { class: 'mini' }, rtl, 'Reads right to left (manga)')),
        h('div', { class: 'sec stack' }, h('h4', {}, 'This page'),
          h('p', { class: 'note' }, page.print
            ? `Page ${studio.pageNumber(page)} has its own settings. Printers usually expect inside pages to match.`
            : `Page ${studio.pageNumber(page)} follows the book. Change a value for a cover or a special page.`),
          num('Bleed', here.bleed, (x) => setHere({ bleed: x }), 1, undefined, 'Bleed on this page'),
          num('Safe area', here.safe, (x) => setHere({ safe: x }), 2, undefined, 'Safe area on this page'),
          num('Crop gap', here.ditch, (x) => setHere({ ditch: x }), 0.5, undefined, 'Crop gap on this page'),
          h('button', { class: 'btn', type: 'button', disabled: !page.print, onclick: () => editPrint(() => undefined) }, 'Use book setting')),
        h('div', { class: 'sec' }, h('h4', {}, 'Page count'),
          h('ul', { class: 'check' },
            h('li', { class: count.blanks ? 'warn' : '' }, count.blanks ? count.message : `${book.pages.length} pages: fits ${spec.binding === 'saddle' ? 'a booklet (multiple of 4)' : spec.binding === 'perfect' || spec.binding === 'hardcover' ? 'a bound book (even)' : 'loose pages'}.`),
            spec.binding === 'perfect' || spec.binding === 'hardcover' ? h('li', { class: 'info' }, `Spine about ${inch(spineWidth(count.total))} on standard 50 lb paper (ask your printer for theirs).`) : null)),
        h('div', { class: 'sec' }, h('h4', {}, 'Checks before printing'), h('ul', { class: 'check' }, checks.map((c) => h('li', { class: c.level === 'ok' ? '' : c.level },
          c.target ? h('button', { type: 'button', onclick: () => openTextFrame(book.id, c.target!.pageId, c.target!.frameId) }, c.text) : c.text)))),
        h('div', { class: 'sec stack' }, h('h4', {}, 'Print and export'),
          h('button', { class: 'btn primary', type: 'button', onclick: () => openExport(studio, 'print') }, 'Print it…'),
          h('button', { class: 'btn', type: 'button', onclick: () => openExport(studio, 'files') }, 'Export files…'),
          h('button', { class: 'btn', type: 'button', 'data-icon': 'image', onclick: async () => {
            const bytes = await renderPagePng(page, art, book.dpi, sheetOf(book));
            download(new Blob([bytes as BlobPart], { type: 'image/png' }), `${pageFileStem(page, studio.pageNumber(page), bookFileStem(book))}.png`);
            toast('Page PNG saved to your downloads.');
          } }, `Just this page (PNG, ${book.dpi} dpi)`)),
      );
    },
    overlay(g, s) {
      if (guides === 'none') return;
      const spec = printOf(book, page);
      const W = page.widthIn * s;
      const H = page.heightIn * s;
      const B = spec.bleed * s;
      const S = spec.safe * s;
      g.save();
      // Guides sit on the board as well as the paper, and the board can be near black: each line
      // gets a pale halo under it so it reads on either.
      const HALO = 'rgba(247,242,232,.7)';
      const haloed = (draw: () => void, color: string, width: number) => {
        g.strokeStyle = HALO; g.lineWidth = width + 2; draw();
        g.strokeStyle = color; g.lineWidth = width; draw();
      };
      g.setLineDash([5, 4]);
      if (B > 0) haloed(() => g.strokeRect(-B, -B, W + B * 2, H + B * 2), 'rgba(184,67,47,.95)', 1.25);
      g.strokeStyle = 'rgba(62,107,58,.95)';
      g.lineWidth = 1.25;
      g.strokeRect(S, S, W - S * 2, H - S * 2);
      g.setLineDash([]);
      // crop marks
      const m = 0.18 * s;
      const off = markOffsetIn(spec) * s + 0.04 * s;
      const marks = () => {
        g.beginPath();
        for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]] as const) {
          const dx = x === 0 ? -1 : 1;
          const dy = y === 0 ? -1 : 1;
          g.moveTo(x + dx * off, y);
          g.lineTo(x + dx * (off + m), y);
          g.moveTo(x, y + dy * off);
          g.lineTo(x, y + dy * (off + m));
        }
        g.stroke();
      };
      g.lineCap = 'round';
      haloed(marks, '#191A1F', 1.25);
      g.restore();
    },
  };
  return mode;
}
