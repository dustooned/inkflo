import type { DeskCtx } from './desk';
import { newId, type Pt } from '../doc/model';
import { panelAt, pointInPoly } from '../geom/carve';
import { AssistLock, type Ruler } from '../draw/assist';
import { measuringPoint, planeMap, scaleSetup, type PerspectiveSetup } from '../geom/perspective';
import { h, numberStepper, seg, slider, toast } from './dom';
import { drawPerspectiveGuides, movePerspectiveHandle, perspectiveHandles } from './perspectiveguides';
import { renderPage } from '../render/page';
import { lettersReady } from '../render/fonts';
import { sheetOf } from '../doc/model';
import { openModal } from './modal';

export function setupAt(ctx: Pick<DeskCtx, 'page' | 'panels'>, at: Pt): PerspectiveSetup | undefined {
  const panel = panelAt(ctx.panels(), at);
  const saved = panel && ctx.page.perspectivePanels?.filter((p) => pointInPoly({ x: p.at.x * ctx.page.widthIn, y: p.at.y * ctx.page.heightIn }, panel.pts)).at(-1);
  const setup = saved?.setup ?? ctx.page.perspective;
  return setup && scaleSetup(setup, ctx.page.widthIn, ctx.page.heightIn);
}

export function commitSetupAt(ctx: DeskCtx, at: Pt, setup: PerspectiveSetup): void {
  const { page, studio } = ctx, panel = panelAt(ctx.panels(), at);
  let index = -1;
  page.perspectivePanels?.forEach((p, i) => { if (panel && pointInPoly({ x: p.at.x * page.widthIn, y: p.at.y * page.heightIn }, panel.pts)) index = i; });
  studio.editPage(page, 'Move perspective ruler', ['perspective', 'perspectivePanels'], (pg) => {
    const value = scaleSetup(setup, 1 / page.widthIn, 1 / page.heightIn);
    if (index >= 0) pg.perspectivePanels![index]!.setup = value;
    else pg.perspective = value;
  });
}

/** Explicit saves are the only document mutations; previews and Cancel leave the book alone. */
export function openPerspective(ctx: DeskCtx, fallback: Ruler): void {
  const { page, book, studio } = ctx;
  let draft: PerspectiveSetup = page.perspective ? scaleSetup(page.perspective, page.widthIn, page.heightIn) : { ruler: structuredClone(fallback) };
  const scope = h('select', { 'aria-label': 'Perspective scope' }, h('option', { value: 'page' }, 'Whole page'), ctx.panels().map((p) => h('option', { value: p.index }, 'Panel ' + (p.index + 1))));
  const fields = h('div', { class: 'stack' });
  draft.ruler.kind = 'perspective';
  const diagram = h('canvas', { class: 'perspective-diagram', width: 800, height: 620, tabindex: 0, 'aria-busy': 'true', 'aria-label': 'Live perspective preview. Use Adjust to drag vanishing points, horizon or plane corners; Hand to pan.' });
  let artwork: HTMLCanvasElement | null = null, closed = false;
  let showGuides = true, showArt = true, opacity = .55, tool: 'adjust' | 'hand' | 'test' = 'adjust', levelHorizon = false;
  let trial: Pt[] = [];
  let view = { scale: 1, x: 0, y: 0 };
  let dragging: { id: string; before: PerspectiveSetup; start: Pt; origin: typeof view; pointer: number } | null = null;
  let measureNote: HTMLParagraphElement | null = null;
  function fit(all: boolean): void {
    const points = [{ x: 0, y: 0 }, { x: page.widthIn, y: page.heightIn }, ...(all ? perspectiveHandles(draft, page.widthIn).map((h) => h.at) : [])];
    const x0 = Math.min(...points.map((p) => p.x)), x1 = Math.max(...points.map((p) => p.x));
    const y0 = Math.min(...points.map((p) => p.y)), y1 = Math.max(...points.map((p) => p.y));
    const scale = Math.min((diagram.width - 100) / (x1 - x0), (diagram.height - 100) / (y1 - y0));
    view = { scale, x: (diagram.width - (x1 - x0) * scale) / 2 - x0 * scale, y: (diagram.height - (y1 - y0) * scale) / 2 - y0 * scale };
    preview();
  }
  function preview(): void {
    if (closed) return;
    if (measureNote && draft.plane) {
      const at = measuringPoint(draft.plane);
      measureNote.textContent = at ? `Diagonal convergence: X ${at.x.toFixed(3)} in, Y ${at.y.toFixed(3)} in.` : 'Measuring diagonals are parallel; the point is at infinity.';
    }
    const g = diagram.getContext('2d')!;
    g.clearRect(0, 0, diagram.width, diagram.height); g.fillStyle = '#e2e5e3'; g.fillRect(0, 0, diagram.width, diagram.height);
    g.save(); g.translate(view.x, view.y);
    g.fillStyle = '#fffdf7'; g.fillRect(0, 0, page.widthIn * view.scale, page.heightIn * view.scale);
    if (showArt && artwork) g.drawImage(artwork, 0, 0, page.widthIn * view.scale, page.heightIn * view.scale);
    g.strokeStyle = '#776b5e'; g.strokeRect(0, 0, page.widthIn * view.scale, page.heightIn * view.scale);
    if (showGuides) drawPerspectiveGuides(g, draft, page.widthIn, page.heightIn, view.scale, { handles: tool === 'adjust', opacity, uiScale: diagram.width / (diagram.getBoundingClientRect().width || diagram.width) });
    if (trial.length) {
      const assist = new AssistLock(draft.ruler, trial[0]!, .06), corrected: Pt[] = [];
      for (const p of trial) corrected.push(...assist.push(p));
      corrected.push(...assist.flush());
      const unit = diagram.width / (diagram.getBoundingClientRect().width || diagram.width);
      for (const [points, ghost] of [[trial, true], [corrected, false]] as const) {
        g.strokeStyle = ghost ? '#71797c' : '#8a3979'; g.lineWidth = (ghost ? 1 : 3) * unit; g.setLineDash(ghost ? [5 * unit, 4 * unit] : []); g.beginPath();
        points.forEach((p, i) => i ? g.lineTo(p.x * view.scale, p.y * view.scale) : g.moveTo(p.x * view.scale, p.y * view.scale)); g.stroke();
      }
      g.setLineDash([]);
    }
    g.restore();
    diagram.style.cursor = tool === 'hand' ? (dragging ? 'grabbing' : 'grab') : 'crosshair';
  }
  const canvasPoint = (e: { clientX: number; clientY: number }): Pt => { const r = diagram.getBoundingClientRect(); return { x: (e.clientX - r.left) * diagram.width / r.width, y: (e.clientY - r.top) * diagram.height / r.height }; };
  const toPage = (p: Pt): Pt => ({ x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale });
  diagram.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || dragging) return;
    const point = canvasPoint(e), at = toPage(point);
    const radius = 23 * diagram.width / diagram.getBoundingClientRect().width / view.scale;
    const handle = showGuides && tool === 'adjust' ? perspectiveHandles(draft, page.widthIn).find((h) => Math.hypot(h.at.x - at.x, h.at.y - at.y) < radius) : null;
    if (tool === 'hand' || tool === 'test' || handle) {
      e.preventDefault(); diagram.setPointerCapture(e.pointerId);
      if (tool === 'test') trial = [at];
      dragging = { id: tool === 'hand' ? 'pan' : tool === 'test' ? 'test' : handle!.id, before: structuredClone(draft), start: tool === 'hand' ? point : at, origin: { ...view }, pointer: e.pointerId }; preview();
    }
  });
  diagram.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== dragging.pointer) return;
    const point = canvasPoint(e);
    if (dragging.id === 'pan') { view.x = dragging.origin.x + point.x - dragging.start.x; view.y = dragging.origin.y + point.y - dragging.start.y; }
    else if (dragging.id === 'test') trial.push(toPage(point));
    else {
      draft = movePerspectiveHandle(dragging.before, dragging.id, dragging.start, toPage(point));
      if (levelHorizon && /^vp[01]$/.test(dragging.id) && draft.ruler.vps.length > 1) draft.ruler.vps[1 - Number(dragging.id.slice(2))]!.y = draft.ruler.vps[Number(dragging.id.slice(2))]!.y;
    }
    preview();
  });
  function finish(cancel: boolean): void {
    if (!dragging) return;
    if (cancel) { draft = dragging.before; view = dragging.origin; if (dragging.id === 'test') trial = []; }
    dragging = null; draw();
  }
  diagram.addEventListener('pointerup', () => finish(false));
  diagram.addEventListener('pointercancel', () => finish(true));
  diagram.addEventListener('lostpointercapture', () => finish(true));
  function zoom(factor: number, point = { x: diagram.width / 2, y: diagram.height / 2 }): void {
    const at = toPage(point), scale = Math.max(.05, Math.min(1500, view.scale * factor));
    view = { scale, x: point.x - at.x * scale, y: point.y - at.y * scale }; preview();
  }
  diagram.addEventListener('wheel', (e) => { e.preventDefault(); if (!dragging) zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, canvasPoint(e)); }, { passive: false });
  const toolbar = h('div', { class: 'perspective-preview-tools' });
  function tools(): void {
    toolbar.replaceChildren(seg([{ id: 'adjust' as const, label: 'Adjust perspective' }, { id: 'hand' as const, label: 'Hand' }, { id: 'test' as const, label: 'Try assist' }], tool, (v) => { tool = v; tools(); preview(); }, 'Preview tool'),
      h('button', { class: 'btn', type: 'button', onclick: () => fit(false) }, 'Fit page'), h('button', { class: 'btn', type: 'button', onclick: () => fit(true) }, 'Fit handles'),
      h('button', { class: 'btn', type: 'button', 'aria-label': 'Zoom preview out', onclick: () => zoom(1 / 1.25) }, '−'), h('button', { class: 'btn', type: 'button', 'aria-label': 'Zoom preview in', onclick: () => zoom(1.25) }, '+'),
      h('button', { class: 'btn', type: 'button', onclick: () => { trial = []; preview(); } }, 'Clear trial'));
  }
  const guideToggle = h('input', { type: 'checkbox', checked: true });
  guideToggle.addEventListener('change', () => { showGuides = guideToggle.checked; preview(); });
  const artToggle = h('input', { type: 'checkbox', checked: true });
  artToggle.addEventListener('change', () => { showArt = artToggle.checked; preview(); });
  const previewControls = h('div', { class: 'perspective-preview-tools' }, h('label', { class: 'mini' }, guideToggle, 'Show guides'), h('label', { class: 'mini' }, artToggle, 'Show artwork'),
    slider('Guide opacity', .15, 1, .05, opacity, (v) => Math.round(v * 100) + '%', (v) => { opacity = v; preview(); }));
  const notice = h('p', { class: 'note', role: 'status' });
  const name = h('input', { 'aria-label': 'Perspective name', placeholder: 'Hallway, eye level', maxlength: 80 });
  const presets = h('select', { 'aria-label': 'Saved perspective' });
  const normalized = () => scaleSetup(draft, 1 / page.widthIn, 1 / page.heightIn);
  function number(label: string, value: number, change: (v: number) => void, min = -1000, max = 1000): HTMLElement {
    const input = h('input', { type: 'number', value: Number(value.toFixed(5)), min, max, required: true, step: 'any', 'aria-label': label });
    input.addEventListener('input', () => {
      const v = input.valueAsNumber;
      if (!Number.isFinite(v) || v < min || v > max) return;
      change(v); preview();
    });
    const step = label === 'Equal divisions' ? 1 : label.includes('(plane)') ? .05 : .1;
    if (label === 'Equal divisions') input.step = '1';
    return h('label', { class: 'field' }, label, numberStepper(input, step));
  }
  function pair(label: string, p: Pt, units = 'in'): HTMLElement {
    const min = units === 'plane' ? 0 : -1000, max = units === 'plane' ? 1 : 1000;
    return h('div', { class: 'perspective-pair' }, number(`${label} X (${units})`, p.x, (v) => p.x = v, min, max), number(`${label} Y (${units})`, p.y, (v) => p.y = v, min, max));
  }
  function draw(): void {
    measureNote = null;
    const r = draft.ruler;
    const count = h('select', { 'aria-label': 'Perspective points' }, [1, 2, 3].map((n) => h('option', { value: n, selected: r.vps.length === n }, n + '-point')));
    count.addEventListener('change', () => {
      const n = Number(count.value);
      r.kind = 'perspective';
      r.vps = Array.from({ length: n }, (_, i) => r.vps[i] ?? (i === 2 ? { x: page.widthIn / 2, y: -page.heightIn * 2 } : { x: page.widthIn * 1.5, y: page.heightIn * 0.4 }));
      r.vertical = n < 3; fit(true); draw();
    });
    fields.replaceChildren(h('label', { class: 'field' }, 'Convergence', count),
      ...r.vps.map((p, i) => h('div', { class: 'perspective-pair' }, number(`Vanishing point ${i + 1} X (in)`, p.x, (v) => p.x = v), number(`Vanishing point ${i + 1} Y (in)`, p.y, (v) => {
        p.y = v;
        if (levelHorizon && i < 2 && r.vps.length > 1) {
          r.vps[1 - i]!.y = v;
          const other = fields.querySelector<HTMLInputElement>(`input[aria-label="Vanishing point ${2 - i} Y (in)"]`);
          if (other && other.valueAsNumber !== v) { other.value = String(v); other.dispatchEvent(new Event('input', { bubbles: true })); }
        }
      }))),
      h('button', { class: 'btn', type: 'button', onclick: () => {
        draft.plane = [{ x: page.widthIn * .1, y: page.heightIn * .9 }, { x: page.widthIn * .9, y: page.heightIn * .9 }, { x: page.widthIn * .65, y: page.heightIn * .45 }, { x: page.widthIn * .35, y: page.heightIn * .45 }]; draw();
      } }, draft.plane ? 'Reset construction plane' : 'Add construction plane'));
    const level = h('input', { type: 'checkbox', checked: levelHorizon });
    level.addEventListener('change', () => { levelHorizon = level.checked; if (levelHorizon && r.vps.length > 1) r.vps[1]!.y = r.vps[0]!.y; draw(); });
    fields.append(h('label', { class: 'mini' }, level, 'Keep horizon level'), slider('Assist strength', .3, 1, .05, r.strength, (v) => Math.round(v * 100) + '%', (v) => { r.strength = v; preview(); }));
    if (draft.plane) {
      fields.append(h('p', { class: 'note' }, 'Plane corners in order: near left, near right, far right, far left. Divisions are equal on this plane, not on the screen.'),
        ...draft.plane.map((p, i) => pair('Corner ' + (i + 1), p)),
        number('Equal divisions', draft.divisions ?? 6, (n) => draft.divisions = Math.round(n), 1, 32));
      const circle = h('input', { type: 'checkbox', checked: draft.circle });
      circle.addEventListener('change', () => { draft.circle = circle.checked || undefined; preview(); });
      const measure = h('input', { type: 'checkbox', checked: draft.measure });
      measure.addEventListener('change', () => { draft.measure = measure.checked || undefined; draw(); });
      fields.append(h('label', { class: 'mini' }, measure, 'Diagonal measuring point'));
      if (draft.measure) {
        measureNote = h('p', { class: 'note' }); fields.append(measureNote);
      }
      fields.append(h('label', { class: 'mini' }, circle, 'Project circle onto plane'),
        h('button', { class: 'btn', type: 'button', disabled: r.vps.length > 2, title: 'Height transfer assumes verticals parallel to the image (one/two-point).', onclick: () => { draft.figure = { from: { x: .2, y: .1 }, to: { x: .7, y: .8 }, height: page.heightIn * .2 }; draw(); } }, 'Add figure height guide'));
      if (draft.figure) {
        fields.append(h('p', { class: 'note' }, 'Same ground plane and equal real-world heights. Positions use 0–1 plane coordinates. Height is the reference stick on the page. Available with one/two-point verticals.'),
          pair('Reference foot', draft.figure.from, 'plane'), pair('Target foot', draft.figure.to, 'plane'),
          number('Reference height (in)', draft.figure.height, (n) => draft.figure!.height = n, .001, page.heightIn * 10),
          h('button', { class: 'btn', type: 'button', onclick: () => { delete draft.figure; draw(); } }, 'Remove figure guide'));
      }
      fields.append(h('button', { class: 'btn', type: 'button', onclick: () => { delete draft.plane; delete draft.figure; draw(); } }, 'Remove construction plane'));
    }
    preview();
  }
  function valid(): boolean {
    for (const input of fields.querySelectorAll<HTMLInputElement>('input[type=number]')) if (!input.reportValidity()) return false;
    if (draft.plane && !planeMap(draft.plane)) { notice.textContent = 'Use four convex corners in order. The plane cannot cross the horizon.'; return false; }
    if (draft.figure && [draft.figure.from, draft.figure.to].some((p) => p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)) { notice.textContent = 'Figure feet must be within 0–1 plane coordinates.'; return false; }
    draft.ruler.kind = 'perspective';
    if (draft.ruler.vps.length === 3) draft.ruler.vertical = false;
    return true;
  }
  function refreshPresets(): void {
    presets.replaceChildren(h('option', { value: '' }, 'Choose saved setup'), ...(book.perspectivePresets ?? []).map((p) => h('option', { value: p.id }, p.name)));
  }
  presets.addEventListener('change', () => {
    const p = book.perspectivePresets?.find((p) => p.id === presets.value);
    if (p) { draft = scaleSetup(p.setup, page.widthIn, page.heightIn); name.value = p.name; fit(true); draw(); }
  });
  scope.addEventListener('change', () => {
    const p = ctx.panels().find((p) => String(p.index) === scope.value);
    const setup = p ? setupAt(ctx, p.centroid) : page.perspective && scaleSetup(page.perspective, page.widthIn, page.heightIn);
    if (setup) { draft = structuredClone(setup); draw(); }
  });
  const save = h('button', { class: 'btn', type: 'button', onclick: () => {
    if (!valid()) return;
    if (!name.value.trim()) { notice.textContent = 'Give this setup a name.'; name.focus(); return; }
    if ((book.perspectivePresets?.length ?? 0) >= 64) { notice.textContent = 'Remove a saved setup before adding another (64 maximum).'; return; }
    const before = structuredClone(book.perspectivePresets);
    const after = [...(before ?? []), { id: newId('persp'), name: name.value.trim(), setup: normalized() }];
    studio.run({ label: 'Save perspective preset', do: () => { book.perspectivePresets = structuredClone(after); }, undo: () => { book.perspectivePresets = structuredClone(before); } });
    refreshPresets(); notice.textContent = 'Saved with this book. Applying makes an independent copy.';
  } }, 'Save named setup');
  const remove = h('button', { class: 'btn', type: 'button', onclick: () => {
    if (!presets.value) return;
    const before = structuredClone(book.perspectivePresets), after = before?.filter((p) => p.id !== presets.value);
    studio.run({ label: 'Remove perspective preset', do: () => { book.perspectivePresets = structuredClone(after); }, undo: () => { book.perspectivePresets = structuredClone(before); } });
    refreshPresets();
  } }, 'Remove named setup');
  function apply(clear = false): boolean {
    if (!clear && !valid()) return false;
    const panel = ctx.panels().find((p) => String(p.index) === scope.value);
    studio.editPage(page, clear ? 'Clear perspective setup' : 'Apply perspective setup', ['perspective', 'perspectivePanels'], (pg) => {
      if (!panel) { if (clear) delete pg.perspective; else pg.perspective = normalized(); }
      else {
        pg.perspectivePanels = (pg.perspectivePanels ?? []).filter((p) => !pointInPoly({ x: p.at.x * page.widthIn, y: p.at.y * page.heightIn }, panel.pts));
        if (!clear) pg.perspectivePanels.push({ at: { x: panel.centroid.x / page.widthIn, y: panel.centroid.y / page.heightIn }, setup: normalized() });
        if (!pg.perspectivePanels.length) delete pg.perspectivePanels;
      }
    });
    ctx.request(); ctx.chrome(); toast(clear ? 'Perspective override cleared' : 'Perspective saved with ' + (panel ? 'panel ' + (panel.index + 1) : 'page')); return true;
  }
  tools(); fit(true); refreshPresets(); draw();
  const live = h('section', { class: 'perspective-live' }, toolbar, previewControls, diagram,
    h('p', { class: 'note' }, 'Drag numbered vanishing points, H for the horizon, or C1–C4 for the plane. Hand pans; the wheel or +/− zooms. Fit handles brings off-page points into view. Try assist shows a temporary purple stroke; the dashed line is your original movement. Strength updates this trial live.'), notice);
  const settings = h('section', { class: 'perspective-settings stack' }, scope, h('div', { class: 'row' }, presets, remove), h('div', { class: 'row' }, name, save), fields);
  openModal({ title: 'Perspective setups', className: 'perspective-dialog',
    detail: h('p', { class: 'note' }, 'Live preview on your artwork. Changes stay in the preview until Apply; Cancel leaves the page unchanged.'),
    content: h('div', { class: 'perspective-workspace' }, live, settings), onClose: () => { closed = true; window.removeEventListener('resize', preview); },
    actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'clear', label: 'Clear override', run: () => apply(true) }, { id: 'apply', label: 'Apply setup', primary: true, run: () => apply() }] });
  preview();
  window.addEventListener('resize', preview);
  void (async () => {
    const art = studio.ensureArt(page);
    try {
      await studio.residency.pin(art); await lettersReady(page.balloons.map((l) => l.cap));
      if (closed) return;
      const dpi = Math.min(1000 / page.widthIn, 1400 / page.heightIn);
      artwork = h('canvas'); artwork.width = Math.round(page.widthIn * dpi); artwork.height = Math.round(page.heightIn * dpi);
      renderPage(artwork.getContext('2d')!, page, art, { scale: dpi, sheet: sheetOf(book) });
      diagram.dataset.artworkReady = 'true'; diagram.setAttribute('aria-busy', 'false'); preview();
    } catch (e) { if (!closed) { diagram.setAttribute('aria-busy', 'false'); notice.textContent = 'Artwork preview: ' + (e instanceof Error ? e.message : String(e)); } }
    finally { studio.residency.unpin(art); }
  })();
}
