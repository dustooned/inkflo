import { prefs } from '../prefs';
import { panelCraftSection } from '../panelcraft';
import { stagingSection } from '../staging';
import { newId, type Beat, type Cut,type CutMode, type PageLayout, type Pt } from '../../doc/model';
import { rhythmSection } from '../rhythm';
import { canEvenOut, cornerOverrides, derivePanels, evenOut, gutterPaths, layoutOf, mapPanelPoint, nearestCut, newCutId, panelAt, panelStack, planKnifeCut, pointInPoly, type Panel } from '../../geom/carve';
import { invert } from '../../engine/core/selxform';
import { anchorFor } from '../../geom/groups';
import { movePanelCuts, sameGutterTopology } from '../../geom/paneltransform';
import { inGutter } from '../../geom/gutters';
import { panelHandles } from '../../geom/gutterhandles';
import { panelPath } from '../../render/page';
import { variantOf, type DeskCtx, type DeskMode } from '../desk';
import { h, seg, slider, toast, tipped } from '../dom';
import { centreCrossing, DEFAULT_GRID, downbeatPanel, gridLines, revealIssues, snapGridCut, staggerCentre } from '../../geom/composition';
import { drawModularGrid } from '../composition';
import { openGrid } from '../grid';
import { openPageTemplates } from '../pagetemplates';
import { applyPageTemplate, splitPanelCuts } from '../../geom/pagetemplates';
import { layoutBins } from '../layoutbins';
import { beatsFollowing, layoutWithOrder, orderPoints } from '../../geom/readingorder';
import { sideChoice } from '../binpanel';
import { resample, pathLength } from '../../engine/core/quickshape';
import { adjustCut, CUT_SHAPE_LABEL, recognizeCut, type CutShape } from '../../geom/cutshape';
import { icon, ICON_BY_LABEL } from '../icons';
import { snapCutEnd } from '../../geom/cutangle';
import { drawCutAngle } from '../cutangleoverlay';
import { panelPlacement } from '../panelplacement';
import { describeTransform, formatLayoutCode, isHandDrawn, LAYOUT_LEGEND, parseLayoutCode, smoothDrawnCuts, transformMatrix } from '../../geom/layoutcode';
import { pageData } from '../../geom/pagedata';
import { codeEditor, jsonButtons } from '../codeeditor';

type Side = 'n' | 's' | 'e' | 'w';
interface Handle {
  side: Side;
  at: Pt;
  cut: Cut;
  axis: 'x' | 'y';
}
type CutMove = Pick<Handle, 'axis' | 'cut' | 'at'>;

function panelNumberAt(panel: Panel, page: DeskCtx['page'], scale: number): Pt | null {
  const { y0, y1 } = panel.bbox;
  const { gutter, border } = layoutOf(page);
  const room = gutter / 2 + border + 11 / scale;
  const top = Math.min(y0 + room, (y0 + y1) / 2);
  for (const y of [top, y0 + (y1 - y0) / 4, (y0 + y1) / 2, y1 - (y1 - y0) / 4]) {
    const hits = panel.pts.flatMap((a, i) => {
      const b = panel.pts[(i + 1) % panel.pts.length]!;
      return (a.y > y) === (b.y > y) ? [] : [a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)];
    }).sort((a, b) => a - b);
    let width = 16 / scale;
    let at: Pt | null = null;
    for (let i = 1; i < hits.length; i += 2) {
      const w = hits[i]! - hits[i - 1]!;
      const point = { x: (hits[i]! + hits[i - 1]!) / 2, y };
      if (w > width && !inGutter(page, point)) { width = w; at = point; }
    }
    if (at) return at;
  }
  return null;
}


/** Layout: carve panels with a knife; drag a panel's edge to move the cut under it. */
/** Smoothing as the slider shows it: the page's own, or the closest match to the older passes. */
const smoothOf = (L: { curve: number; smooth?: number }) => L.smooth ?? (L.curve <= 0 ? 0 : L.curve === 1 ? 0.5 : 1);

/** The icon for each shape a held cut can settle into. */
const CUT_SHAPE_ICON = { line: ICON_BY_LABEL['Straight line']!, arc: ICON_BY_LABEL.Arc!, polyline: ICON_BY_LABEL['Zig-zag']!, smooth: ICON_BY_LABEL['Smooth curve']! } as const;

export function layoutDesk(ctx: DeskCtx): DeskMode {
  const { studio, book, page } = ctx;
  let showGrid = true;
  let trail: Pt[] | null = null;
  let straight = false;
  let heldStraight = false;
  /** The last straight cut's snap, for the angle readout. */
  let snapped = false;
  let shiftSteps = false;
  /** Auto Shape: the shape a held knife stroke snapped to, and where the pen was then. */
  let held: { cut: CutShape; grab: Pt } | null = null;
  let holdTimer = 0;
  let autoShape = true;
  let sel: number | null = null;
  const placement = panelPlacement(ctx, () => sel, (index) => { sel = index; });
  let hoverCut: CutMove | null = null;
  /** What the Select tool's current press went to. */
  let routed: 'place' | 'resize' | null = null;
  let drag: { moves: CutMove[]; start: Pt; before: Cut[]; count: number; blocked: boolean; whole: boolean } | null = null;
  let preview: ReturnType<NonNullable<DeskMode['layoutPreview']>>;
  let curveId: string | undefined;
  let curveDrag: 0 | 1 | undefined;
  const curveCut = () => displayPage().cuts.find((c) => c.id === curveId);
  function controlsFor(c: Cut): [Pt, Pt] {
    if (c.handles) return c.handles;
    const points = c.extended?.length ? c.extended : c.pts;
    const [a, m, n, b] = resample(points, 4) as [Pt, Pt, Pt, Pt];
    // Fit the cubic through the existing cut at t = 1/3 and t = 2/3.
    const fit = (axis: keyof Pt) => {
      const first = 27 * m[axis] - 8 * a[axis] - b[axis];
      const second = 27 * n[axis] - a[axis] - 8 * b[axis];
      return [(2 * first - second) / 18, (2 * second - first) / 18];
    };
    const [x1, x2] = fit('x');
    const [y1, y2] = fit('y');
    return [{ x: x1!, y: y1! }, { x: x2!, y: y2! }];
  }

  const displayPage = () => (placement.preview() ?? preview)?.page ?? page;
  const displayPanels = () => (placement.preview() ?? preview)?.panels ?? ctx.panels();
  const selected = (): Panel | null => (sel === null ? null : displayPanels()[sel] ?? null);
  const panelIndexAt = (p: Pt) => panelAt(ctx.panels(), p)?.index ?? null;

  function handles(): Handle[] {
    const selectedPanel = selected();
    if (!selectedPanel) return [];
    // on the edges the panel really shares, so angled, curved and zig-zag panels get handles too
    return panelHandles(displayPage(), selectedPanel.source ?? selectedPanel);
  }

  const handleAt = (p: Pt, r: number): Handle | null => {
    return handles().find((hd) => Math.abs(hd.at.x - p.x) <= r && Math.abs(hd.at.y - p.y) <= r) ?? null;
  };

  function gutterAt(p: Pt, r: number): CutMove | null {
    const near = nearestCut(page, p);
    if (!near || near.d > layoutOf(page).gutter / 2 + r) return null;
    const axis = Math.abs(near.n.x) >= Math.abs(near.n.y) ? 'x' : 'y';
    return { cut: near.cut, axis, at: p };
  }

  function panelMoves(): Handle[] {
    const edges = handles();
    return edges.filter((edge) => edges.some((other) => other.axis === edge.axis && other.side !== edge.side && other.cut.id !== edge.cut.id));
  }

  function holdToStraight(): void {
    clearTimeout(holdTimer);
    if (!autoShape || !trail || trail.length < 2 || heldStraight) return;
    holdTimer = window.setTimeout(() => {
      if (!trail || Math.hypot(trail.at(-1)!.x - trail[0]!.x, trail.at(-1)!.y - trail[0]!.y) * ctx.scale() < 22) return;
      // snap to the cleanest shape the stroke looks like: line, arc, zig-zag or a smoothed curve
      const cut = recognizeCut(trail, ctx.scale());
      held = { cut, grab: trail.at(-1)! };
      heldStraight = cut.kind === 'line';
      trail = cut.pts.map((q) => ({ ...q }));
      ctx.hint(CUT_SHAPE_LABEL[cut.kind] + ' · keep holding and drag to adjust', { control: h('span', { class: 'hint-icon' }, icon(CUT_SHAPE_ICON[cut.kind], 18)) });
      ctx.request();
    }, 550);
  }

  function cancelDrag(): void {
    placement.clear();
    clearTimeout(holdTimer);
    trail = null;
    held = null;
    drag = null;
    curveDrag = undefined;
    preview = undefined;
  }

  /** One undo step: every hand-drawn cut loses its wobble. */
  function smoothCuts(): void {
    const next = smoothDrawnCuts(page, ctx.scale());
    if (JSON.stringify(next) === JSON.stringify(page.cuts)) { ctx.hint('These cuts are already smooth.', { timeout: 2500 }); return; }
    studio.editPage(page, 'Smooth cuts', ['cuts'], (p) => { p.cuts = smoothDrawnCuts(p, ctx.scale()); });
    ctx.chrome();
    ctx.request();
  }

  // ---- Layout as code (in the sidebar, applied live to the canvas)
  let codeOpen = (() => { try { return localStorage.getItem('inkflo:layout-code') === '1' && !prefs().classroom; } catch { return false; } })();
  let codeBefore: { cuts: Cut[]; layout: PageLayout | undefined } | null = null;
  let lastWritten = '';
  const livePanels = h('ol', { class: 'script-code-live', 'aria-label': 'Panels as read so far' });
  const layoutCode = codeEditor({
    label: 'Layout as text',
    minHeight: 260,
    parse: (text) => parseLayoutCode(text, page),
    onLive: (text) => {
      const parsed = parseLayoutCode(text, page);
      // keep the page as it was while a line is half typed; apply once everything reads
      if (parsed.errors.length) return;
      const next = { cuts: parsed.cuts, layout: parsed.layout };
      if (JSON.stringify(next) === JSON.stringify({ cuts: page.cuts, layout: layoutOf(page) })) return;
      codeBefore ??= { cuts: structuredClone(page.cuts), layout: structuredClone(page.layout) };
      page.cuts = next.cuts;
      page.layout = next.layout;
      lastWritten = formatLayoutCode(page);
      paintLive();
      ctx.request();
    },
    onSettle: () => {
      const was = codeBefore;
      codeBefore = null;
      if (!was) return;
      const now = { cuts: structuredClone(page.cuts), layout: structuredClone(page.layout) };
      const apply = (s: typeof now) => { page.cuts = structuredClone(s.cuts); page.layout = structuredClone(s.layout); };
      studio.run({ label: 'Edit layout as text', do: () => apply(now), undo: () => apply(was) }, true);
      studio.markStage(page, 'layout', 1);
      ctx.chrome();
    },
  });
  function paintLive(): void {
    livePanels.replaceChildren(...derivePanels(page).map((q) => h('li', {}, h('b', {}, 'Panel ' + (q.index + 1)),
      h('span', {}, `${(q.bbox.x1 - q.bbox.x0).toFixed(2)} × ${(q.bbox.y1 - q.bbox.y0).toFixed(2)} in at ${q.bbox.x0.toFixed(2)},${q.bbox.y0.toFixed(2)}`),
      q.transform ? h('small', {}, 'moved') : null)));
  }
  function codePanel(): HTMLElement {
    // rewrite the text only when the page changed somewhere else (keeps comments while typing)
    const current = formatLayoutCode(page);
    if (!layoutCode.focused() && current !== lastWritten) { layoutCode.setText(current); lastWritten = current; }
    layoutCode.paint();
    paintLive();
    return h('div', { class: 'layout-code' },
      h('div', { class: 'insp-head' }, h('div', { class: 'kick' }, 'Layout'), h('div', { class: 'ins-title' }, 'Layout as text')),
      h('div', { class: 'sec stack' }, layoutCode.editor, layoutCode.problems,
        h('p', { class: 'note flush' }, 'Inches from the top-left of the page. The page updates when every line reads, and each pause is one undo step. Draw on the canvas any time and the text follows.')),
      h('div', { class: 'sec' }, h('h4', {}, 'Panels'), livePanels),
      h('details', { class: 'sec' }, h('summary', {}, 'Legend'),
        h('dl', { class: 'code-legend' }, LAYOUT_LEGEND.flatMap((l) => [h('dt', {}, h('code', {}, l.code)), h('dd', {}, l.means)]))),
      h('details', { class: 'sec' }, h('summary', {}, 'For developers: page data (JSON)'),
        jsonButtons(`${book.title} page ${book.pages.indexOf(page) + 1}`, () => pageData(book, page))));
  }
  function setCodeOpen(on: boolean): void {
    codeOpen = on;
    try { localStorage.setItem('inkflo:layout-code', on ? '1' : '0'); } catch { /* private mode */ }
    ctx.stage.closest('.screen')?.classList.toggle('layout-code-open', on);
    ctx.chrome();
  }
  queueMicrotask(() => ctx.stage.closest('.screen')?.classList.toggle('layout-code-open', codeOpen));

  /** Set the selected panel's move, turn and scale (one undo step). */
  function setPanelNumbers(p: Panel, numbers: { move: Pt; turn: number; scale: number }): void {
    const src = p.source ?? p;
    const anchor = anchorFor(src);
    const at = { x: anchor.x / page.widthIn, y: anchor.y / page.heightIn };
    studio.editPage(page, 'Panel numbers', ['layout'], (pg) => {
      const L = layoutOf(pg);
      const others = (L.panelTransforms ?? []).filter((t) => !pointInPoly({ x: t.at.x * pg.widthIn, y: t.at.y * pg.heightIn }, src.pts));
      const still = numbers.move.x === 0 && numbers.move.y === 0 && numbers.turn === 0 && numbers.scale === 1;
      const order = Math.max(0, ...others.map((t) => t.order)) + 1;
      const transforms = still ? others : [...others, { at, matrix: transformMatrix(src.centroid, numbers.move, numbers.turn, numbers.scale), order: p.transform?.order ?? order }];
      pg.layout = { ...L, panelTransforms: transforms };
      if (!transforms.length) delete pg.layout.panelTransforms;
    });
    ctx.chrome();
    ctx.request();
  }
  function panelNumbers(p: Panel): HTMLElement {
    const now = p.transform && p.source ? describeTransform(p.transform, p.source.centroid) : { move: { x: 0, y: 0 }, turn: 0, scale: 1 };
    const field = (label: string, value: number, step: number, min: number, max: number, set: (v: number) => void) => {
      const input = h('input', { type: 'number', step, min, max, value: Number(value.toFixed(3)), 'aria-label': `Panel ${p.index + 1} ${label}` });
      input.addEventListener('change', () => { const v = input.valueAsNumber; if (Number.isFinite(v) && v >= min && v <= max) set(v); else input.value = String(Number(value.toFixed(3))); });
      return h('label', { class: 'field' }, label, input);
    };
    const b = p.bbox;
    return h('div', { class: 'panel-numbers' },
      h('div', { class: 'rows' }, 'Position', h('b', {}, `${b.x0.toFixed(2)}, ${b.y0.toFixed(2)} in`)),
      h('div', { class: 'rows' }, 'Size', h('b', {}, `${(b.x1 - b.x0).toFixed(2)} × ${(b.y1 - b.y0).toFixed(2)} in`)),
      h('div', { class: 'type-grid' },
        field('Move right (in)', now.move.x, 0.05, -50, 50, (v) => setPanelNumbers(p, { ...now, move: { x: v, y: now.move.y } })),
        field('Move down (in)', now.move.y, 0.05, -50, 50, (v) => setPanelNumbers(p, { ...now, move: { x: now.move.x, y: v } })),
        field('Turn (°)', now.turn, 1, -360, 360, (v) => setPanelNumbers(p, { ...now, turn: v })),
        field('Scale', now.scale, 0.05, 0.1, 5, (v) => setPanelNumbers(p, { ...now, scale: v }))),
      p.transform ? h('button', { class: 'btn', type: 'button', onclick: () => setPanelNumbers(p, { move: { x: 0, y: 0 }, turn: 0, scale: 1 }) }, 'Put back in place') : null);
  }

  function setLayout(patch: Partial<PageLayout>, commit: boolean): void {
    const before = layoutOf(page);
    const layout = { ...before, ...patch };
    const reflow = before.curve !== layout.curve;
    const cuts = reflow ? movePanelCuts(page, new Map(), layout) : page.cuts;
    const styled = { ...page, layout, cuts };
    const valid = !reflow || sameGutterTopology(page, styled);
    if (commit) {
      preview = undefined;
      if (valid) studio.editPage(page, 'Panel style', reflow ? ['layout', 'cuts'] : ['layout'], (p) => {
        p.layout = layout;
        if (reflow) p.cuts = cuts;
      });
      else { toast('That curve setting would disconnect a gutter.'); ctx.chrome(); }
    } else if (valid) preview = { page: styled, panels: reflow ? derivePanels(styled) : ctx.panels() };
    ctx.request();
  }

  const drawAngle = (g: CanvasRenderingContext2D, s: number, a: Pt, b: Pt, isSnapped: boolean) =>
    drawCutAngle(g, s, s / ctx.scale(), a, b, { snapped: isSnapped, steps: shiftSteps, page, minLen: 18 / ctx.scale() });

  const cutMode = (): CutMode => (variantOf(mode, 'knife') === 'across' ? 'across' : 'panel');
  /** The moved panel a knife stroke is drawn over (topmost), if any: that panel is cut in place. */
  /** Halfway along a stroke (a straight cut is just its two ends). */
  function strokeMid(points: Pt[]): Pt | undefined {
    if (points.length <= 2) return points.length ? { x: (points[0]!.x + points.at(-1)!.x) / 2, y: (points[0]!.y + points.at(-1)!.y) / 2 } : undefined;
    return points[Math.floor(points.length / 2)];
  }
  function placedUnder(points: Pt[]): Panel | null {
    const mid = strokeMid(points);
    if (!mid) return null;
    return panelStack(ctx.panels()).reverse().find((p) => p.transform && pointInPoly(mid, p.pts)) ?? null;
  }
  function knifePreview(points: Pt[], isStraight: boolean) {
    const placed = placedUnder(points);
    const inverse = placed?.transform ? invert(placed.transform.matrix) : null;
    // over a moved panel: plan in its own (source) space, cutting only that panel
    const source = inverse ? points.map((q) => mapPanelPoint(q, inverse)) : points;
    const grid = page.grid ?? book.fixedGrid;
    const stroke = !placed && showGrid && grid ? snapGridCut(page, grid, source, 10 / ctx.scale()) : source;
    const length = pathLength(stroke);
    const sampled = !isStraight && stroke.length > 3 && length > 0 ? resample(stroke, Math.max(4, Math.min(220, Math.ceil(length * 18)))) : stroke;
    const clean = sampled.map((p, i) => {
      const a = sampled[i - 1], b = sampled[i + 1];
      return a && b ? { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 } : p;
    });
    const mid = strokeMid(points)!;
    const plan = placed && inverse
      ? planKnifeCut(page, clean, 'panel', isStraight, mapPanelPoint(mid, inverse))
      : planKnifeCut(page, clean, cutMode(), isStraight);
    // the stroke is shown where it was drawn
    const shown = inverse && placed?.transform ? stroke.map((q) => mapPanelPoint(q, placed.transform!.matrix)) : stroke;
    return { stroke: shown, plan, placed, gridGutter: !placed && stroke !== points ? grid?.gutter : undefined };
  }
  const templates = () => openPageTemplates(page, (template) => {
    studio.editPage(page, 'Apply ' + template.name, ['cuts', 'layout', 'grid', 'downbeat'], (p) => applyPageTemplate(p, template));
    sel = null;
    ctx.chrome();
    ctx.request();
  }, true);
  // ---- Reading order: tap panels in the order they're read
  let taps: Panel[] = [];
  const sameSource = (a: Panel, b: Panel) => (a.source ?? a).index === (b.source ?? b).index;
  function setOrder(points: Pt[] | null, label: string): void {
    const next = layoutWithOrder(page, points);
    const beats = beatsFollowing(page, next);
    studio.editPage(page, label, ['layout', 'beats'], (pg) => { pg.layout = next; pg.beats = beats; });
    taps = [];
    sel = null;
    ctx.chrome();
    ctx.request();
  }
  function finishOrder(): void {
    if (!taps.length) return;
    // panels not tapped follow in their current order
    const rest = displayPanels().filter((q) => !taps.some((t) => sameSource(t, q)));
    setOrder(orderPoints(page, [...taps, ...rest]), 'Reading order');
    ctx.hint('Reading order set. The script moved with its panels.', { timeout: 3000 });
  }
  function tapOrder(p: Pt): void {
    const hit = panelAt(displayPanels(), p);
    if (!hit) return;
    const at = taps.findIndex((t) => sameSource(t, hit));
    if (at >= 0) taps = taps.slice(0, at); // tap a numbered panel again to go back to it
    else taps.push(hit);
    if (taps.length >= displayPanels().length) { finishOrder(); return; }
    ctx.chrome();
    ctx.request();
  }
  const side = sideChoice('layout', 'Panels', () => ctx.chrome());
  const bins = layoutBins({
    page, stage: ctx.stage, toPage: (e) => ctx.toPage(e),
    applyPage(template) {
      studio.editPage(page, 'Apply ' + template.name, ['cuts', 'layout', 'grid', 'downbeat'], (p) => applyPageTemplate(p, template));
      sel = null;
      ctx.chrome();
      ctx.request();
    },
    splitPanel(template, at) {
      const cuts = splitPanelCuts(page, at, template);
      if (!cuts) return false;
      studio.editPage(page, 'Split panel with ' + template.name, ['cuts'], (p) => { p.cuts = [...p.cuts, ...cuts]; });
      sel = null;
      ctx.chrome();
      ctx.request();
      return true;
    },
  });
  function markDownbeat(panel: Panel, clear = false): void {
    studio.editPage(page, clear ? 'Clear downbeat' : 'Mark downbeat', ['downbeat'], (pg) => {
      if (clear) delete pg.downbeat;
      else {
        const at = anchorFor(panel.source ?? panel);
        pg.downbeat = { x: at.x / pg.widthIn, y: at.y / pg.heightIn };
      }
    });
    ctx.chrome();
  }

  const mode: DeskMode = {
    id: 'layout',
    actions: [
      { label: 'Page templates', glyph: '▦', run: templates },
      { label: 'Smooth cuts', glyph: '〜', disabled: () => !page.cuts.some((c) => isHandDrawn(c, page)), run: smoothCuts },
      { label: 'Even out', glyph: '⇔', disabled: () => !canEvenOut(page), run: () => studio.editPage(page, 'Even out', ['cuts'], (p) => (p.cuts = evenOut(p))) },
      { label: 'Remove cut', glyph: '⌫', run: () => { mode.tool = 'erase'; ctx.chrome(); ctx.request(); } },
    ],
    tools: [
      { id: 'knife', label: 'Knife', glyph: '⟋', key: 'k', group: 'cut', variants: [
        { id: 'across', label: 'Across page', glyph: '⟋' },
        { id: 'panel', label: 'One panel', glyph: '⟷' },
      ] },
      { id: 'erase', label: 'Remove cut', glyph: '⌫', key: 'e', group: 'cut' },
      { id: 'resize', label: 'Resize gutters', glyph: '⇔', key: 'r', group: 'edit' },
      { id: 'select', label: 'Select', glyph: '↖', key: 'q', group: 'edit' },
      { id: 'place', label: 'Transform panel', glyph: '↗', key: 'v', group: 'edit' },
      { id: 'curve', label: 'Curve edges', glyph: '⌒', key: 'b', group: 'edit' },
      { id: 'order', label: 'Reading order', glyph: '①', key: 'o', group: 'edit' },
    ],
    tool: 'knife',
    cursor: () => {
      if (mode.tool === 'knife') return 'cross';
      if (mode.tool === 'curve') return 'cross';
      if (mode.tool === 'place') return 'move';
      if (mode.tool === 'select') { const edge = drag?.moves[0] ?? hoverCut; return !edge ? 'default' : edge.axis === 'x' ? 'ew-resize' : 'ns-resize'; }
      if (mode.tool === 'order') return 'pointer';
      if (mode.tool !== 'resize') return '';
      const edge = drag?.moves[0] ?? hoverCut;
      return !edge || drag?.whole ? 'move' : edge.axis === 'x' ? 'ew-resize' : 'ns-resize';
    },
    ctx(bar) {
      if (mode.tool !== 'order' && taps.length) taps = [];
      bar.append(h('button', { class: 'btn document-option code-tool', type: 'button', 'aria-pressed': String(codeOpen), title: 'Type exact panel positions and sizes in the sidebar', onclick: () => setCodeOpen(!codeOpen) }, codeOpen ? 'Close text' : 'Edit as text'));
      const L = layoutOf(page);
      if (mode.tool === 'place' || mode.tool === 'select') {
        if (mode.tool === 'select') bar.append(h('span', { class: 'hint' }, 'Tap a panel to select it, drag to move it, or drag a gutter to resize.'));
        bar.append(...placement.controls());
        return;
      }
      if (mode.tool === 'order') {
        const n = displayPanels().length;
        bar.append(
          h('span', { class: 'hint' }, taps.length ? `${taps.length} of ${n} · tap the next panel · tap a numbered one to go back` : `Tap the panels in the order they’re read${L.order?.length ? ' · this page has its own order' : ''}`),
          h('button', { class: 'btn primary', type: 'button', disabled: !taps.length, title: 'Panels not tapped follow in their current order', onclick: finishOrder }, 'Done'),
          h('button', { class: 'btn', type: 'button', disabled: !taps.length, onclick: () => { taps = []; ctx.chrome(); ctx.request(); } }, 'Start over'),
          h('button', { class: 'btn', type: 'button', disabled: !L.order?.length, title: 'Read rows top to bottom, then across (right to left for manga)', onclick: () => setOrder(null, 'Automatic reading order') }, 'Automatic order'));
        return;
      }
      if (mode.tool === 'knife') {
        const snap = h('input', { type: 'checkbox', checked: autoShape });
        snap.addEventListener('change', () => (autoShape = snap.checked));
        bar.append(seg<CutMode>([{ id: 'across', label: 'Across page', hint: 'Cuts every panel along your swipe' }, { id: 'panel', label: 'One panel', hint: 'Cuts only the first panel you cross' }], cutMode(), (v) => ctx.setVariant('knife', v), 'Cut mode'),
          h('label', { class: 'mini', title: 'Hold at the end of a cut: it snaps to a straight line, an arc, a zig-zag or a smooth curve. Keep holding and drag to adjust.' }, snap, 'Auto Shape'));
      }
      bar.append(
        tipped('The space between panels', slider('Gutter', 0, 2, 0.01, L.gutter, (v) => `${v.toFixed(2)}″`, (v) => setLayout({ gutter: v }, false), (v) => setLayout({ gutter: v }, true))),
        tipped('The thickness of panel borders', slider('Border', 0, 0.12, 0.005, L.border, (v) => `${(v * 72).toFixed(1)}pt`, (v) => setLayout({ border: v }, false), (v) => setLayout({ border: v }, true))),
        h('span', { title: 'Rounds the bends in cuts you draw with the Knife. Straight cuts stay straight: bend a gutter with Curve edges (B).' },
          tipped('How round the bends are in cuts you draw', slider('Smoothing', 0, 100, 5, Math.round(smoothOf(L) * 100), (v) => `${v}%`, (v) => setLayout({ smooth: v / 100 }, false), (v) => setLayout({ smooth: v / 100 }, true)))),
        h('button', { class: 'btn', type: 'button', disabled: !page.cuts.some((c) => isHandDrawn(c, page)), title: 'Take the wobble out of hand-drawn cuts: straight where they are nearly straight, curved where they curve', onclick: smoothCuts }, 'Smooth cuts'),
        h('button', { class: 'btn document-option', type: 'button', disabled: !canEvenOut(page), title: 'Evenly space a straight grid', onclick: () => studio.editPage(page, 'Even out', ['cuts'], (p) => (p.cuts = evenOut(p))) }, 'Even out'),
        h('span', { class: 'hint' }, mode.tool === 'knife' ? (cutMode() === 'panel' ? 'Draw a line through a panel. It runs on to the panel’s borders.' : 'Draw a line across the page. It runs on to the page edges.') : mode.tool === 'resize' ? 'Drag a gutter or panel handle' : mode.tool === 'curve' ? 'Select a gutter, then drag a Bézier handle' : 'Click a gutter to remove it'),
      );
    },
    inspector(el) {
      if (codeOpen && !prefs().classroom) { el.append(codePanel()); return; }
      el.append(side.switcher());
      if (side.bins()) { bins.refresh(); el.append(bins.el); return; }
      const ps = displayPanels();
      const p = selected();
      el.append(h('div', { class: 'insp-head' }, h('div', { class: 'kick' }, 'Layout'), h('div', { class: 'ins-title' }, `${ps.length} panel${ps.length === 1 ? '' : 's'}`)));
      const paper = layoutOf(page).gutterPaper;
      const paperType = paper === null ? 'transparent' : !paper || paper.toLowerCase() === '#ffffff' ? 'white' : 'custom';
      const color = h('input', { type: 'color', value: paperType === 'custom' ? paper : '#d9e2df', 'aria-label': 'Custom gutter colour' });
      color.addEventListener('change', () => { setLayout({ gutterPaper: color.value }, true); ctx.chrome(); });
      el.append(h('div', { class: 'sec stack' }, h('h4', {}, 'Gutter background'),
        seg([{ id: 'white', label: 'White' }, { id: 'transparent', label: 'Transparent' }, { id: 'custom', label: 'Custom' }], paperType, (v) => {
          setLayout({ gutterPaper: v === 'transparent' ? null : v === 'white' ? '#ffffff' : color.value }, true);
          ctx.chrome();
        }, 'Gutter background'), paperType === 'custom' ? color : null));
      const edge = h('input', { type: 'checkbox', checked: layoutOf(page).edgeBorder ?? false });
      edge.addEventListener('change', () => setLayout({ edgeBorder: edge.checked }, true));
      el.append(h('div', { class: 'sec' }, h('label', { class: 'mini' }, edge, 'Outline page edge')));
      const radius = layoutOf(page).cornerRadius ?? 0;
      el.append(h('div', { class: 'sec' }, slider('Round corners', 0, 0.5, 0.01, radius, (v) => `${v.toFixed(2)}″`, (v) => setLayout({ cornerRadius: v }, false), (v) => setLayout({ cornerRadius: v }, true))));
      if (ps.length) {
        el.append(rhythmSection(page, ps.length, sel, (i) => { sel = i; ctx.chrome(); ctx.request(); }, (i, value) => {
          studio.editPage(page, 'Set transition', ['beats'], (pg) => {
            while (pg.beats.length <= i) pg.beats.push({ id: newId('bt'), desc: '', lines: [] });
            const b = pg.beats[i]!;
            if (value) b.transition = value; else delete b.transition;
          });
          ctx.chrome();
        }));
        if (sel !== null && sel < ps.length) {
          const edit = (label: string, fn: (pg: typeof page, b: Beat) => void) => {
            const i = sel!;
            studio.editPage(page, label, ['beats'], (pg) => {
              while (pg.beats.length <= i) pg.beats.push({ id: newId('bt'), desc: '', lines: [] });
              fn(pg, pg.beats[i]!);
            });
            ctx.chrome();
          };
          el.append(stagingSection(page.beats[sel], (staging) => edit('Edit staging notes', (_pg, b) => { if (staging) b.staging = staging; else delete b.staging; }), page.id + ':' + sel));
          el.append(panelCraftSection(page, ps.length, sel,
            (key, text) => edit('Edit panel intent', (_pg, b) => {
              const intent = { ...b.intent };
              if (text) intent[key] = text; else delete intent[key];
              if (Object.keys(intent).length) b.intent = intent; else delete b.intent;
            }),
            (on) => edit(on ? 'Mark page turn' : 'Clear page turn', (pg, b) => {
              for (const other of pg.beats) delete other.turn;
              if (on) b.turn = true;
            })));
        }
      }
      const downbeat = downbeatPanel(page, ps);
      const crossing = centreCrossing(page);
      const staggered = crossing ? staggerCentre(page) : undefined;
      const activeCuts = new Set(gutterPaths(page).map(({ cut }) => cut.id));
      const unused = page.cuts.length - activeCuts.size;
      el.append(
        h('div', { class: 'sec stack' }, h('h4', {}, 'Grids and saved layouts'),
          h('p', { class: 'note flush' }, 'Tap a grid to lay out the page, or drag it onto a panel to split just that panel.'),
          h('button', { class: 'btn', type: 'button', onclick: () => side.open('bins') }, 'Browse grids and saved layouts')),
      );
      const grid = page.grid ?? book.fixedGrid;
      const show = h('input', { type: 'checkbox', checked: showGrid, disabled: !grid });
      show.addEventListener('change', () => { showGrid = show.checked; ctx.request(); });
      el.append(h('div', { class: 'sec' }, h('h4', {}, 'Modular grid'),
        h('label', { class: 'mini' }, show, 'Show grid guides and snap cuts to them'),
        grid ? h('p', { class: 'note' }, grid.columns.length + ' columns × ' + grid.rows.length + ' rows' + (book.fixedGrid ? ' · book grid enabled' : '')) : null,
        h('button', { class: 'btn', type: 'button', onclick: () => openGrid(ctx, grid ?? DEFAULT_GRID) }, 'Grid settings')));
      if (p) {
        const beat = page.beats[p.index];
        const overrides = cornerOverrides(page, p);
        const otherCorners = (layoutOf(page).panelCorners ?? []).filter((entry) => !overrides.includes(entry));
        const anchor = anchorFor(p.source ?? p);
        const at = { x: anchor.x / page.widthIn, y: anchor.y / page.heightIn };
        const setRadius = (v: number, commit: boolean) => setLayout({ panelCorners: [...otherCorners, { at, radius: v }] }, commit);
        el.append(
          h('div', { class: 'sec' }, h('h4', {}, `Panel ${p.index + 1}`),
            panelNumbers(p),
            h('div', { class: 'rows' }, 'Reading order', h('b', {}, String(p.index + 1))),
            slider('Panel corner radius', 0, 0.5, 0.01, overrides.at(-1)?.radius ?? radius, (v) => `${v.toFixed(2)}″`, (v) => setRadius(v, false), (v) => { setRadius(v, true); ctx.chrome(); }),
            overrides.length ? h('button', { class: 'btn', type: 'button', onclick: () => { setLayout({ panelCorners: otherCorners }, true); ctx.chrome(); } }, 'Use page radius') : null,
            h('button', { class: 'btn', type: 'button', onclick: () => markDownbeat(p, p === downbeat) }, p === downbeat ? 'Clear downbeat' : 'Mark downbeat'),
            beat ? h('p', { class: 'note' }, h('strong', {}, 'Script: '), beat.desc || '(no description)') : h('p', { class: 'note' }, 'Nothing written for this panel yet.')),
        );
      }
      el.append(
        h('div', { class: 'sec' }, h('h4', {}, 'Page'),
          h('div', { class: 'rows' }, 'Cuts', h('b', {}, String(page.cuts.length))),
          unused > 0 ? h('button', { class: 'btn', type: 'button', onclick: () => {
            studio.editPage(page, 'Remove unused cuts', ['cuts'], (p) => { p.cuts = p.cuts.filter((cut) => activeCuts.has(cut.id)); });
            ctx.chrome();
          } }, `Remove ${unused} unused ${unused === 1 ? 'cut' : 'cuts'}`) : null,
          h('div', { class: 'rows' }, 'Panels written', h('b', {}, String(page.beats.length))),
          downbeat ? h('div', { class: 'rows' }, 'Downbeat', h('b', {}, 'Panel ' + (downbeat.index + 1))) : null,
          !downbeat && ps.length > 1 ? h('button', { class: 'btn', type: 'button', onclick: () => markDownbeat(ps.at(-1)!) }, 'Mark last panel as downbeat') : null,
          crossing ? h('p', { class: 'note' }, 'A gutter crossing sits at the centre. Stagger the cuts to move attention away from the crossing.') : null,
          staggered ? h('button', { class: 'btn', type: 'button', onclick: () => {
            studio.editPage(page, 'Stagger centre crossing', ['cuts'], (pg) => (pg.cuts = staggered));
            ctx.chrome();
          } }, 'Stagger centre') : null,
          ...revealIssues(book, page, ps).map(({ text }) => h('p', { class: 'warnline' }, text)),
          page.beats.length && ps.length !== page.beats.length ? h('p', { class: 'note' }, h('strong', {}, 'Count differs: '), `${page.beats.length} written, ${ps.length} panels.`) : null,
          h('p', { class: 'note' }, 'One panel cuts the first panel you cross completely. Across page cuts every panel along the swipe.')),
      );
    },
    contextMenu() {
      const use = (id: string, variant?: string) => () => { if (variant) ctx.setVariant(id, variant); mode.tool = id; ctx.chrome(); ctx.request(); };
      const knife = variantOf(mode, 'knife');
      return [
        { label: 'Across page', key: 'K', checked: mode.tool === 'knife' && knife === 'across', run: use('knife', 'across') },
        { label: 'One panel', checked: mode.tool === 'knife' && knife === 'panel', run: use('knife', 'panel') },
        { label: 'Remove cut', key: 'E', checked: mode.tool === 'erase', run: use('erase') },
        { label: 'Resize gutters', key: 'R', checked: mode.tool === 'resize', run: use('resize') },
        { label: 'Select', key: 'Q', checked: mode.tool === 'select', run: use('select') },
        { label: 'Transform panel', key: 'V', checked: mode.tool === 'place', run: use('place') },
        { label: 'Curve edges', key: 'B', checked: mode.tool === 'curve', run: use('curve') },
        { label: 'Reading order', key: 'O', checked: mode.tool === 'order', run: use('order') },
        'sep',
        { label: 'Page templates…', run: templates },
        { label: 'Even out', disabled: !canEvenOut(page), run: () => studio.editPage(page, 'Even out', ['cuts'], (q) => (q.cuts = evenOut(q))) },
      ];
    },
    down(p, e) {
      if (mode.tool === 'order') { tapOrder(p); return; }
      if (mode.tool === 'place') { placement.down(p, e); return; }
      if (mode.tool === 'curve') {
        const c = curveCut();
        const reach = (e.pointerType === 'touch' ? 16 : 10) / ctx.scale();
        const hit = c ? controlsFor(c).findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) < reach) : -1;
        if (hit >= 0) curveDrag = hit as 0 | 1;
        else curveId = gutterAt(p, reach)?.cut.id;
        return;
      }
      if (mode.tool === 'knife') {
        trail = [p];
        straight = e.shiftKey;
        heldStraight = false;
        held = null;
        snapped = false;
        shiftSteps = false;
        sel = panelIndexAt(p);
        return;
      }
      if (mode.tool === 'resize') {
        const reach = (e.pointerType === 'touch' ? 15 : 8) / ctx.scale();
        const edge = handleAt(p, reach) ?? gutterAt(p, reach);
        if (!edge) sel = panelIndexAt(p);
        const moves = edge ? [edge] : panelMoves();
        if (moves.length) drag = { moves, start: p, before: page.cuts, count: ctx.panels().length, blocked: false, whole: !edge };
        ctx.chrome();
        return;
      }
      if (mode.tool === 'select') {
        // pointer: a box handle first, then a gutter or its handle, otherwise the panel under the tap
        const reach = (e.pointerType === 'touch' ? 15 : 8) / ctx.scale();
        routed = null;
        if (placement.tryGrab(p, e)) { routed = 'place'; return; }
        const edge = handleAt(p, reach) ?? gutterAt(p, reach);
        if (edge) {
          routed = 'resize';
          drag = { moves: [edge], start: p, before: page.cuts, count: ctx.panels().length, blocked: false, whole: false };
          ctx.chrome();
          return;
        }
        routed = 'place';
        placement.down(p, e);
        ctx.chrome();
        return;
      }
    },
    move(p, e) {
      if (mode.tool === 'place' || (mode.tool === 'select' && routed === 'place')) { placement.move(p, e); return; }
      if (curveDrag !== undefined) {
        const original = page.cuts.find((c) => c.id === curveId);
        if (!original) return;
        const handles = [...controlsFor(original)] as [Pt, Pt];
        handles[curveDrag] = p;
        const cuts = movePanelCuts(page, new Map(), layoutOf(page), new Map([[original.id, { ...original, handles }]]));
        const next = { ...page, cuts };
        if (sameGutterTopology(page, next)) preview = { page: next, panels: derivePanels(next) };
        return;
      }
      if (trail && held) {
        trail = adjustCut(held.cut, held.grab, p, ctx.scale()).pts;
        if (held.cut.kind === 'line' && trail.length === 2) {
          const sn = snapCutEnd(trail[0]!, trail[1]!, e.shiftKey ? 15 : 0);
          trail = [trail[0]!, sn.end];
          snapped = sn.snapped;
          shiftSteps = e.shiftKey;
        }
        return;
      }
      if (trail) {
        straight = e.shiftKey || heldStraight;
        if (straight) {
          // straight cuts click to level, upright and diagonals; Shift steps by 15°
          const sn = snapCutEnd(trail[0]!, p, e.shiftKey ? 15 : 0);
          trail = [trail[0]!, sn.end];
          snapped = sn.snapped;
          shiftSteps = e.shiftKey;
        }
        else if (Math.hypot(p.x - trail[trail.length - 1]!.x, p.y - trail[trail.length - 1]!.y) > 2.2 / ctx.scale()) {
          trail.push(p);
          holdToStraight();
        }
        return;
      }
      if (drag) {
        const d = drag;
        const delta = { x: p.x - d.start.x, y: p.y - d.start.y };
        if (!preview && Math.hypot(delta.x, delta.y) * ctx.scale() < 3) return;
        const grid = page.grid ?? book.fixedGrid;
        const axes = showGrid && grid && !e.shiftKey && !d.whole ? gridLines(page, grid) : undefined;
        const shifts = new Map(d.moves.map((m) => {
          const at = m.cut.pts[0]![m.axis] + delta[m.axis];
          const snap = axes?.[m.axis].find((v) => Math.abs(v - at) * ctx.scale() <= 8);
          return [m.cut.id, { axis: m.axis, by: snap === undefined ? delta[m.axis] : snap - m.cut.pts[0]![m.axis] }];
        }));
        const next = movePanelCuts({ ...page, cuts: d.before }, shifts);
        const movedPage = { ...page, cuts: next };
        const panels = derivePanels(movedPage);
        d.blocked = panels.length !== d.count || !sameGutterTopology(page, movedPage) || panels.some(({ bbox }) => bbox.x1 - bbox.x0 < 0.08 || bbox.y1 - bbox.y0 < 0.08);
        if (d.blocked) return;
        preview = [...shifts.values()].some((v) => Math.abs(v.by) > 1e-6) ? { page: movedPage, panels } : undefined;
      }
    },
    hover(p) {
      hoverCut = null;
      if (p && (mode.tool === 'erase' || mode.tool === 'resize' || mode.tool === 'select')) hoverCut = gutterAt(p, 8 / ctx.scale());
    },
    up(p, e) {
      if (mode.tool === 'place' || (mode.tool === 'select' && routed === 'place')) { placement.up(p, e); return; }
      clearTimeout(holdTimer);
      if (e.type === 'pointercancel') { cancelDrag(); ctx.chrome(); return; }
      if (mode.tool === 'erase') {
        const c = gutterAt(p, (e.pointerType === 'touch' ? 15 : 8) / ctx.scale());
        if (c) {
          studio.editPage(page, 'Remove cut', ['cuts'], (pg) => (pg.cuts = pg.cuts.filter((x) => x.id !== c.cut.id)));
          sel = null;
          ctx.chrome();
        }
        return;
      }
      if (curveDrag !== undefined) {
        const cuts = preview?.page.cuts;
        curveDrag = undefined;
        preview = undefined;
        if (cuts) studio.editPage(page, 'Curve panel edge', ['cuts'], (pg) => { pg.cuts = cuts; });
        ctx.chrome();
        return;
      }
      if (trail) {
        const shaped = held;
        held = null;
        const isStraight = shaped ? shaped.cut.kind === 'line' : straight || heldStraight || e.shiftKey;
        // a straight cut ends where its snapped preview ends
        const points = shaped && shaped.cut.kind !== 'line' ? adjustCut(shaped.cut, shaped.grab, p, ctx.scale()).pts
          : isStraight ? [trail[0]!, trail.length === 2 ? trail[1]! : snapCutEnd(trail[0]!, p, e.shiftKey ? 15 : 0).end] : [...trail, p];
        const { plan, gridGutter, placed } = knifePreview(points, isStraight);
        trail = null;
        sel = null; // reading-order indices shift when panels split
        if (plan) {
          const cut = { id: newCutId(), ...plan.cut };
          const useGridGutter = gridGutter !== undefined && !page.cuts.length;
          studio.editPage(page, placed || cutMode() === 'panel' ? 'Cut panel' : 'Cut across', useGridGutter || placed ? ['cuts', 'layout'] : ['cuts'], (pg) => {
            if (useGridGutter) pg.layout = { ...layoutOf(pg), gutter: gridGutter };
            pg.cuts.push(cut);
            // both halves of a moved panel keep its move, so the slice stays where it was drawn
            if (placed?.transform && placed.source) {
              const t = placed.transform;
              const extra = derivePanels(pg).filter((q) => !q.transform && pointInPoly(q.centroid, placed.source!.pts))
                .map((q) => ({ at: { x: q.centroid.x / pg.widthIn, y: q.centroid.y / pg.heightIn }, matrix: [...t.matrix] as typeof t.matrix, order: t.order }));
              if (extra.length) pg.layout = { ...layoutOf(pg), panelTransforms: [...(layoutOf(pg).panelTransforms ?? []), ...extra] };
            }
          });
          studio.markStage(page, 'layout', 1);
          ctx.chrome();
        } else if (points.some((q) => Math.hypot(q.x - points[0]!.x, q.y - points[0]!.y) * ctx.scale() >= 18)) {
          toast(cutMode() === 'panel' ? 'Draw the line across the panel you want to cut.' : 'Draw a longer line across the page.');
        }
        return;
      }
      if (drag) {
        const { whole, before } = drag;
        const now = preview?.page.cuts;
        drag = null;
        preview = undefined;
        if (now && page.cuts === before) studio.editPage(page, whole ? 'Move panel boundaries' : 'Move gutter', ['cuts'], (pg) => (pg.cuts = now));
        ctx.chrome();
      }
    },
    pinchTransform: (g) => mode.tool === 'place' || mode.tool === 'select' ? placement.pinch(g) : false,
    layoutPreview: () => placement.preview() ?? preview,
    viewBleed: () => mode.tool === 'place' && placement.showBleed(),
    overlay(g, s) {
      const ps = displayPanels();
      const grid = page.grid ?? book.fixedGrid;
      if (showGrid && grid) drawModularGrid(g, page, grid, s);
      const downbeat = downbeatPanel(page, ps);
      // panel numbers
      g.save();
      const numSize = Math.max(13, Math.min(22, 0.12 * s));
      g.font = `600 ${numSize}px ${getComputedStyle(document.body).getPropertyValue('--mono') || 'monospace'}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (mode.tool === 'order') {
        // the order being tapped: big numbers on tapped panels, faded current numbers on the rest
        for (const p of ps) {
          const at = panelNumberAt(p, displayPage(), s) ?? p.centroid;
          const k = taps.findIndex((t) => sameSource(t, p));
          const r = Math.max(14, 0.22 * s);
          g.beginPath();
          g.arc(at.x * s, at.y * s, r, 0, Math.PI * 2);
          g.fillStyle = k >= 0 ? '#2F6F7E' : 'rgba(255,253,247,.85)';
          g.fill();
          g.lineWidth = 2;
          g.strokeStyle = k >= 0 ? '#1d4a54' : 'rgba(25,26,31,.35)';
          g.stroke();
          g.fillStyle = k >= 0 ? '#fff' : 'rgba(25,26,31,.45)';
          g.font = `700 ${Math.round(r * 1.05)}px system-ui, sans-serif`;
          g.fillText(k >= 0 ? String(k + 1) : String(p.index + 1), at.x * s, at.y * s + 1);
        }
        g.restore();
        return;
      }
      for (const p of ps) {
        const at = panelNumberAt(p, displayPage(), s);
        if (!at) continue;
        const label = (p === downbeat ? '◆ ' : '') + String(p.index + 1).padStart(2, '0');
        // a paper pill behind the number keeps it readable over art
        const w = g.measureText(label).width + numSize * 0.9, ht = numSize * 1.5;
        g.fillStyle = 'rgba(255,253,247,.88)';
        g.beginPath();
        g.roundRect(at.x * s - w / 2, at.y * s - ht / 2, w, ht, ht / 2);
        g.fill();
        g.fillStyle = p === downbeat ? '#8F4723' : 'rgba(25,26,31,.72)';
        g.fillText(label, at.x * s, at.y * s + 1);
      }
      const p = selected();
      if (mode.tool === 'place' || (mode.tool === 'select' && p)) placement.overlay(g, s, p);
      else if (p) {
        g.fillStyle = 'rgba(47,111,126,.10)';
        g.fill(panelPath(p.pts, s));
        g.strokeStyle = '#2F6F7E';
        g.lineWidth = 2;
        g.setLineDash([7, 5]);
        g.stroke(panelPath(p.pts, s));
        g.setLineDash([]);
      }
      if (mode.tool === 'resize' || mode.tool === 'select') {
        for (const hd of handles()) {
          g.fillStyle = '#FFFDF7';
          g.strokeStyle = '#2F6F7E';
          g.lineWidth = 2;
          g.beginPath();
          g.roundRect(hd.at.x * s - 6, hd.at.y * s - 6, 12, 12, 2);
          g.fill();
          g.stroke();
        }
        if (p && panelMoves().length) {
          const { x, y } = p.centroid;
          g.fillStyle = '#2F6F7E';
          g.font = 'bold 18px sans-serif';
          g.textBaseline = 'middle';
          g.fillText('✥', x * s, y * s);
        }
      }
      if (mode.tool === 'curve') {
        const c = curveCut();
        if (c) {
          const path = c.extended?.length ? c.extended : c.pts;
          const handles = controlsFor(c);
          g.strokeStyle = '#2F6F7E'; g.lineWidth = 1.5; g.fillStyle = '#fff';
          for (const [i, q] of handles.entries()) {
            const a = i === 0 ? path[0]! : path.at(-1)!;
            g.beginPath(); g.moveTo(a.x * s, a.y * s); g.lineTo(q.x * s, q.y * s); g.stroke();
            g.beginPath(); g.arc(q.x * s, q.y * s, 5, 0, Math.PI * 2); g.fill(); g.stroke();
          }
        }
      }
      const highlighted = drag?.moves.map((m) => m.cut.id) ?? (hoverCut ? [hoverCut.cut.id] : []);
      g.save();
      g.beginPath(); g.rect(0, 0, page.widthIn * s, page.heightIn * s); g.clip();
      for (const { cut, points } of gutterPaths(displayPage())) {
        if (!highlighted.includes(cut.id)) continue;
        g.strokeStyle = mode.tool === 'erase' || drag?.blocked ? '#B8432F' : '#2F6F7E';
        g.lineWidth = 3;
        g.setLineDash([6, 5]);
        g.beginPath();
        points.forEach((q, i) => (i ? g.lineTo(q.x * s, q.y * s) : g.moveTo(q.x * s, q.y * s)));
        g.stroke();
        g.setLineDash([]);
      }
      g.restore();
      if (trail && trail.length > 1) {
        const { stroke, plan } = knifePreview(trail, straight || heldStraight);
        g.strokeStyle = plan ? '#2F6F7E' : '#B8432F';
        g.lineWidth = 2.2;
        g.lineCap = 'round';
        g.setLineDash([8, 7]);
        g.beginPath();
        stroke.forEach((q, i) => (i ? g.lineTo(q.x * s, q.y * s) : g.moveTo(q.x * s, q.y * s)));
        g.stroke();
        drawAngle(g, s, trail[0]!, trail.at(-1)!, trail.length === 2 && snapped);
      }
      g.restore();
    },
    key(e) {
      const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number] | undefined>)[e.key];
      if (arrow && (mode.tool === 'place' || mode.tool === 'select') && !(e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]'))) {
        const step = e.shiftKey ? 0.1 : 0.01;
        if (placement.nudge(arrow[0] * step, arrow[1] * step)) return true;
      }
      if (e.key === 'Escape') {
        cancelDrag();
        sel = null;
        ctx.chrome();
        ctx.request();
        return true;
      }
      return false;
    },
    dispose() { cancelDrag(); bins.dispose(); },
  };
  return mode;
}
