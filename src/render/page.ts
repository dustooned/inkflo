import { cutoutPath } from '../geom/collage';
import { drawTypeFrames } from './typeset';
import { drawMarks } from './marks';
import { clipBaseOf, DEFAULT_SHEET, tonesOf, type Layer, type LayerGroup, type LayerType, type LetterSheet, type Page, type PlacedImage } from '../doc/model';
import type { PageArt } from '../draw/residency';
import { area, cornerOverrides, derivePanels, gutterPaths, layoutOf, panelStack, type Panel } from '../geom/carve';
import { panelForGroup } from '../geom/groups';
import { paintBalloonGroup } from './caption';
import { captionGroups } from '../geom/captiongroup';
import { drawLayerAsTone, drawScreenTone, type ToneArea } from './tone';

/**
 * The one page renderer (rule 5). Screen, thumbnails, covers, print PNGs and every export draw
 * through `renderPage`, so what is approved on screen is what ships.
 *
 * Order: gutter paper → panel paper → Background layers → each panel group (clipped to its panel
 * when masked) → gutter bands and borders → over-frame layers → Over-panels group → balloons.
 * Gutter bands are drawn over masked art, and all ink rings are drawn before all paper fills, so
 * crossings show a clean plus.
 */

export const COLORS = {
  gutter: '#FFFFFF',
  panel: '#FFFDF7',
  ink: '#191A1F',
};

export interface RenderOptions {
  /** Pixels per inch of the target. */
  scale: number;
  /** Which layer types to draw (default: all). */
  types?: Partial<Record<LayerType, boolean>>;
  /** Leave out layers that don't print (pencil, reference): print and exports. */
  printOnly?: boolean;
  balloons?: boolean;
  /** Panel paper and gutters. Off = art only on a transparent page. */
  frame?: boolean;
  /** Include borders on an inks separation without painting panel paper. */
  frameInk?: boolean;
  whiteBackground?: boolean;
  knockoutPanels?: boolean;
  /** Render transformed panels into the print bleed. */
  bleed?: number;
  /** Use unprinted white paper for tonal separation. */
  whitePaper?: boolean;
  /** A replacement canvas for a layer (the live stroke while drawing), by layer id. */
  live?: Record<string, HTMLCanvasElement>;
  /** A temporary image transform shown while the user drags. */
  placement?: { id: string; image: PlacedImage };
  /** Pre-derived panels, when the caller already has them. */
  panels?: Panel[];
  /** Balloons to skip (being dragged on the overlay, for instance). */
  skipBalloon?: string;
  /**
   * Resampling for scaled layer planes. Exports keep 'high'; the screen uses 'low' while a
   * gesture is under way, because 'high' downscaling of every 300 dpi plane per frame is the
   * heaviest work an iPad does while drawing.
   */
  smoothing?: ImageSmoothingQuality;
  /** Artist marks (default: with the lettering; art-only renders and separations leave them out). */
  marks?: boolean;
  /** Only these groups' layers (export by panel). */
  onlyGroups?: Set<string>;
  /** Isolate artwork while retaining its clipping dependencies (canvas layer picking). */
  onlyLayers?: Set<string>;
  /** Observe the same bottom-to-top paint order without maintaining a second layer stack. */
  visitLayer?: (layer: Layer, group: LayerGroup) => void;
  /** The book's lettering style sheet (type sizes). */
  sheet?: LetterSheet;
}

/**
 * Draw `paint` (page-sized, origin at the trim) kept only inside the gutter bands: the same bands
 * the gutter paper is painted in, so gutter art fills the gutters exactly.
 */
export function inGutterBands(g: CanvasRenderingContext2D, page: Page, s: number, W: number, H: number, paint: (c: CanvasRenderingContext2D) => void): void {
  const gutter = layoutOf(page).gutter;
  if (!gutter || !gutterPaths(page).length) return;
  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.ceil(W));
  off.height = Math.max(1, Math.ceil(H));
  const o = off.getContext('2d')!;
  paint(o);
  o.globalCompositeOperation = 'destination-in';
  o.lineCap = 'round';
  o.lineJoin = 'round';
  o.lineWidth = gutter * s;
  o.strokeStyle = '#000';
  o.stroke(gutterBandPath(page, s));
  g.drawImage(off, 0, 0);
}

export function panelPath(pts: readonly { x: number; y: number }[], s: number): Path2D {
  const p = new Path2D();
  pts.forEach((q, i) => (i ? p.lineTo(q.x * s, q.y * s) : p.moveTo(q.x * s, q.y * s)));
  p.closePath();
  return p;
}

export function gutterBandPath(page: Page, s: number): Path2D {
  const p = new Path2D();
  for (const { points } of gutterPaths(page)) {
    points.forEach((q, i) => (i ? p.lineTo(q.x * s, q.y * s) : p.moveTo(q.x * s, q.y * s)));
  }
  return p;
}

/** Cut away convex corners, including at junctions, without changing panel ownership. */
function roundedPanelPath(panel: Panel, scale: number, radius: number): Path2D {
  const path = new Path2D();
  const pts = panel.pts;
  const winding = Math.sign(area(pts));
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i + pts.length - 1) % pts.length]!, b = pts[i]!, c = pts[(i + 1) % pts.length]!;
    const u = Math.hypot(a.x - b.x, a.y - b.y), v = Math.hypot(c.x - b.x, c.y - b.y);
    const turn = ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) / (u * v);
    const cut = turn * winding > 0.17 ? Math.min(radius, u / 2, v / 2) : 0;
    const start = cut ? { x: b.x + (a.x - b.x) * cut / u, y: b.y + (a.y - b.y) * cut / u } : b;
    const end = cut ? { x: b.x + (c.x - b.x) * cut / v, y: b.y + (c.y - b.y) * cut / v } : b;
    if (i) path.lineTo(start.x * scale, start.y * scale);
    else path.moveTo(start.x * scale, start.y * scale);
    if (cut) path.quadraticCurveTo(b.x * scale, b.y * scale, end.x * scale, end.y * scale);
  }
  path.closePath();
  return path;
}

export function roundCorners(g: CanvasRenderingContext2D, page: Page, panels: Panel[], s: number, paper: string | null, edges = false): boolean {
  const { cornerRadius = 0, border, panelCorners } = layoutOf(page);
  if (!cornerRadius && !panelCorners?.length) return false;
  const radii = panels.map((panel) => cornerOverrides(page, panel).at(-1)?.radius ?? cornerRadius);
  if (!radii.some(Boolean)) return false;
  const round = new Path2D();
  const outside = new Path2D();
  outside.rect(0, 0, page.widthIn * s, page.heightIn * s);
  panels.forEach((panel, i) => round.addPath(roundedPanelPath(panel, s, radii[i]!)));
  outside.addPath(round);
  g.save();
  if (paper === null) g.globalCompositeOperation = 'destination-out';
  g.fillStyle = paper ?? '#000';
  g.fill(outside, 'evenodd');
  g.restore();
  if (edges && border) {
    g.save();
    g.clip(outside, 'evenodd');
    g.lineWidth = border * 2 * s;
    g.lineJoin = 'round';
    g.strokeStyle = COLORS.ink;
    g.stroke(round);
    g.restore();
  }
  return true;
}

/** Gutter bands and trim border, on top of the panel art. */
export function drawGutters(g: CanvasRenderingContext2D, page: Page, s: number, opts: { paper?: boolean; whitePaper?: boolean; panels?: Panel[] } = {}): void {
  const { gutter, border, edgeBorder, gutterPaper = COLORS.gutter } = layoutOf(page);
  const paper = opts.paper === false ? null : opts.whitePaper ? '#fff' : gutterPaper;
  const path = gutterBandPath(page, s);
  g.save();
  g.beginPath();
  g.rect(0, 0, page.widthIn * s, page.heightIn * s);
  g.clip();
  const panels = opts.panels ?? derivePanels(page);
  const fixed = panels.filter((panel) => !panel.transform);
  if (fixed.length) roundCorners(g, page, fixed, s, paper, true);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = COLORS.ink;
  if (border) {
    g.save();
    if (fixed.length !== panels.length) {
      const visible = new Path2D();
      for (const panel of fixed) visible.addPath(panelPath(panel.pts, s));
      g.clip(visible);
    }
    g.lineWidth = (gutter + border * 2) * s;
    g.stroke(path);
    g.restore();
  }
  if (opts.paper === false || (!opts.whitePaper && gutterPaper === null)) {
    g.globalCompositeOperation = 'destination-out';
    g.strokeStyle = '#000';
  } else g.strokeStyle = opts.whitePaper ? '#FFFFFF' : gutterPaper ?? COLORS.gutter;
  if (gutter) {
    g.lineWidth = gutter * s;
    g.stroke(path);
  }
  g.globalCompositeOperation = 'source-over';
  g.strokeStyle = COLORS.ink;
  if (border && edgeBorder) {
    if (fixed.length !== panels.length) {
      const visible = new Path2D();
      for (const panel of fixed) visible.addPath(panelPath(panel.pts, s));
      g.clip(visible);
    }
    g.lineWidth = border * s * 2;
    g.strokeRect(0, 0, page.widthIn * s, page.heightIn * s);
  }
  g.restore();
}

export function drawBalloons(g: CanvasRenderingContext2D, page: Page, s: number, sheet: LetterSheet = DEFAULT_SHEET, skip?: string): void {
  for (const group of captionGroups(page.balloons)) {
    const visible = group.filter((l) => l.id !== skip);
    if (visible.length) paintBalloonGroup(g, visible, sheet, s, page.widthIn, page.heightIn);
  }
}

export function drawPagePaper(g: CanvasRenderingContext2D, page: Page, panels: Panel[], s: number, white = false, cutout = false): void {
  const { gutterPaper: color } = layoutOf(page);
  g.fillStyle = white ? '#FFFFFF' : color ?? COLORS.gutter;
  g.fillRect(0, 0, page.widthIn * s, page.heightIn * s);
  g.fillStyle = white ? '#FFFFFF' : COLORS.panel;
  for (const p of panels) if (!p.transform) g.fill(panelPath(p.pts, s));
  if (color === null && !white && panels.some((p) => p.transform)) {
    const vacant = new Path2D();
    for (const p of panels) if (p.source) vacant.addPath(panelPath(p.source.pts, s));
    g.save(); g.globalCompositeOperation = 'destination-out'; g.fill(vacant); g.restore();
  }
  if (cutout && !white) clearGutterPaper(g, page, panels, s);
}

/** Apply the transparent paper cutout to an exported layer below the frame. */
export function clearGutterPaper(g: CanvasRenderingContext2D, page: Page, panels: Panel[], s: number): void {
  const { gutter, gutterPaper } = layoutOf(page);
  if (gutterPaper !== null) return;
  if (gutter) {
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.lineCap = g.lineJoin = 'round';
    g.lineWidth = gutter * s;
    g.stroke(gutterBandPath(page, s));
    g.restore();
  }
  roundCorners(g, page, panels.filter((p) => !p.transform), s, null, false);
}

export function placedPanelPath(page: Page, panel: Panel, scale: number): Path2D {
  const radius = cornerOverrides(page, panel).at(-1)?.radius ?? layoutOf(page).cornerRadius ?? 0;
  return radius ? roundedPanelPath(panel, scale, radius) : panelPath(panel.pts, scale);
}

export function paintPlacedFrame(g: CanvasRenderingContext2D, page: Page, panel: Panel, s: number, kind: 'paper' | 'ink', white = false): void {
  const path = placedPanelPath(page, panel, s);
  if (kind === 'paper') { g.fillStyle = white ? '#fff' : COLORS.panel; g.fill(path); }
  else if (layoutOf(page).border) {
    g.strokeStyle = COLORS.ink; g.lineJoin = 'round'; g.lineWidth = layoutOf(page).border * s; g.stroke(path);
  }
}

export function applyPanelTransform(g: CanvasRenderingContext2D, panel: Panel, s: number): void {
  const m = panel.transform?.matrix;
  if (m) g.transform(m[0], m[1], m[2], m[3], m[4] * s, m[5] * s);
}

/** Should this layer draw under these options? */
export function shows(layer: Layer, group: LayerGroup, opts: Pick<RenderOptions, 'types' | 'printOnly' | 'onlyGroups'>): boolean {
  if (!layer.visible || !group.visible) return false;
  if (opts.printOnly && !layer.prints) return false;
  if (opts.types && opts.types[layer.type] === false) return false;
  if (opts.onlyGroups && !opts.onlyGroups.has(group.id)) return false;
  return true;
}

/** Normal planes span the page. Imported planes are positioned in document units. */
export function drawLayerBitmap(g: CanvasRenderingContext2D, canvas: HTMLCanvasElement, w: number, h: number, scale: number, image?: PlacedImage): void {
  if (!image) {
    g.drawImage(canvas, 0, 0, w, h);
    return;
  }
  g.save();
  g.beginPath();
  g.rect(0, 0, w, h);
  g.clip();
  g.translate(image.x * scale, image.y * scale);
  g.rotate(image.rotation * Math.PI / 180);
  const width = image.width * scale;
  const height = image.height * scale;
  const cut = cutoutPath(image, scale);
  if (cut.length >= 3) {
    // a collage piece: its paper edge first (outset by the stroke), then only the cut shows
    const path = new Path2D();
    cut.forEach((q, i) => (i ? path.lineTo(q.x, q.y) : path.moveTo(q.x, q.y)));
    path.closePath();
    if (image.edge && image.edge.width > 0) {
      g.save();
      g.fillStyle = g.strokeStyle = image.edge.color;
      g.lineJoin = 'round';
      g.lineWidth = image.edge.width * scale * 2;
      g.fill(path);
      g.stroke(path);
      g.restore();
    }
    g.clip(path);
  }
  g.drawImage(canvas, -width / 2, -height / 2, width, height);
  g.restore();
}

const outlineCache = new WeakMap<HTMLCanvasElement, { key: string; canvas: HTMLCanvasElement }>();

/**
 * The layer with an outline: its silhouette, filled with the outline colour, stamped in a ring of
 * offsets (a dilation) behind the art. Cached per plane, revision, size and settings, so a
 * settled page costs one drawImage per outlined layer.
 */
function outlinedLayer(plane: HTMLCanvasElement, W: number, H: number, scale: number, image: PlacedImage | undefined, outline: { width: number; color: string }, rev: string): HTMLCanvasElement | null {
  const w = Math.ceil(W), h = Math.ceil(H);
  if (w < 1 || h < 1 || w * h > 40_000_000) return null;
  const key = [w, h, scale, rev, outline.width, outline.color, image ? JSON.stringify(image) : ''].join('|');
  const hit = outlineCache.get(plane);
  if (hit && hit.key === key) return hit.canvas;
  const art = makeCanvasLike(w, h);
  drawLayerBitmap(art.getContext('2d')!, plane, W, H, scale, image);
  const shape = makeCanvasLike(w, h);
  const sg = shape.getContext('2d')!;
  sg.drawImage(art, 0, 0);
  sg.globalCompositeOperation = 'source-in';
  sg.fillStyle = outline.color;
  sg.fillRect(0, 0, w, h);
  const out = hit && hit.canvas.width === w && hit.canvas.height === h ? hit.canvas : makeCanvasLike(w, h);
  const o = out.getContext('2d')!;
  o.clearRect(0, 0, w, h);
  const r = Math.max(0.5, outline.width * scale);
  // two rings keep wide outlines solid; enough steps keep the edge round
  for (const radius of r > 3 ? [r, r * 0.55] : [r]) {
    const steps = Math.max(8, Math.min(48, Math.round(2 * Math.PI * radius / 1.5)));
    for (let i = 0; i < steps; i++) {
      const t = i / steps * Math.PI * 2;
      o.drawImage(shape, Math.cos(t) * radius, Math.sin(t) * radius);
    }
  }
  o.drawImage(art, 0, 0);
  art.width = 0;
  shape.width = 0;
  outlineCache.set(plane, { key, canvas: out });
  return out;
}

function makeCanvasLike(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * One printing layer as the page shows it, with its looks (tone, outline, Show as tone) and at
 * `alpha`: the exports use this so a layer looks the same in every file (rule 5).
 */
export function paintLayerLook(g: CanvasRenderingContext2D, l: Layer, group: LayerGroup, art: PageArt, W: number, H: number, scale: number, alpha: number): void {
  // clip to layer below: the layer is kept to where its base has paint, so every file agrees
  const base = l.clipBelow ? clipBaseOf(group.layers, group.layers.indexOf(l)) : null;
  if (base) {
    if (!base.visible || !base.prints) return;
    const { clipBelow: _clip, ...plain } = l;
    if (drawClipped(g, W, H, alpha, (c) => paintLayerLook(c, plain, group, art, W, H, scale, 1), (c) => paintLayerLook(c, base, group, art, W, H, scale, 1))) return;
  }
  g.globalAlpha = alpha;
  if (l.screenTone) drawToneLayer(g, l, group, art, { scale }, W, H);
  else {
    tonesOf(l).forEach((t, n) => drawScreenTone(g, t, W, H, scale, undefined, n ? `${l.id}:${n}` : l.id));
    const c = art.parked ? null : art.planes[l.id];
    if (c && c.width) {
      const rev = String(art.revs[l.id] ?? 0);
      const done = l.outline && l.outline.width > 0 ? outlinedLayer(c, W, H, scale, l.image, l.outline, rev) : null;
      if (done) g.drawImage(done, 0, 0, W, H);
      else if (!(l.asTone && drawLayerAsTone(g, l, c, rev, W, H, scale, l.image, undefined, drawLayerBitmap))) drawLayerBitmap(g, c, W, H, scale, l.image);
    }
  }
  g.globalAlpha = 1;
}

/** The looks a layer's pixels carry that a plain bitmap would not: named for other apps' notes. */
export function layerLooks(l: Layer): string[] {
  const out: string[] = [];
  if (l.outline && l.outline.width > 0) out.push('Outline');
  if (l.asTone) out.push('Show as tone');
  if (l.screenTone) out.push('Screen tone');
  if (l.pixelTransforms?.some((e) => 'kind' in e && e.kind === 'adjustment')) out.push('Adjustments');
  if (l.image?.cutout) out.push(l.image.torn ? 'Torn cut-out' : 'Cut-out');
  return out;
}

/**
 * A tone layer: its areas, optionally multiplied over what is under them and optionally kept to the
 * painted pixels of the group's colour layers (clip to fill). Clipping draws the tone on a page-sized
 * scratch canvas first, then keeps only where the colour layers have paint.
 */
function drawToneLayer(g: CanvasRenderingContext2D, l: Layer, group: LayerGroup, art: PageArt | null, opts: RenderOptions, W: number, H: number, area?: ToneArea): void {
  const draw = (t: CanvasRenderingContext2D) => tonesOf(l).forEach((tone, n) => drawScreenTone(t, tone, W, H, opts.scale, area, n ? `${l.id}:${n}` : l.id));
  const w = Math.ceil(W), h = Math.ceil(H);
  const fills = l.clipToFill && art && !art.parked ? group.layers.filter((x) => x.type === 'colour' && !x.screenTone && x.visible && art.planes[x.id]?.width) : [];
  const alpha = g.globalAlpha;
  if (!fills.length || w * h > 40_000_000) {
    if (l.clipToFill && art && !art.parked && !fills.length) return; // clipped to fills that do not exist: nothing shows
    if (l.blend === 'multiply') { g.save(); g.globalCompositeOperation = 'multiply'; draw(g); g.restore(); } else draw(g);
    return;
  }
  const scratch = makeCanvasLike(w, h);
  const sg = scratch.getContext('2d')!;
  draw(sg);
  // keep only where the colour layers have paint
  const paint = makeCanvasLike(w, h);
  const pg = paint.getContext('2d')!;
  for (let i = fills.length - 1; i >= 0; i--) drawLayerBitmap(pg, art!.planes[fills[i]!.id]!, W, H, opts.scale, fills[i]!.image);
  sg.globalCompositeOperation = 'destination-in';
  sg.drawImage(paint, 0, 0);
  g.save();
  g.globalAlpha = alpha;
  if (l.blend === 'multiply') g.globalCompositeOperation = 'multiply';
  g.drawImage(scratch, 0, 0, W, H);
  g.restore();
  scratch.width = 0;
  paint.width = 0;
}

/** One layer's own pixels, tone and looks onto `g` at whatever `g.globalAlpha` is. */
function drawLayerBody(g: CanvasRenderingContext2D, l: Layer, group: LayerGroup, art: PageArt | null, opts: RenderOptions, W: number, H: number, area?: ToneArea): void {
  if (l.screenTone) { drawToneLayer(g, l, group, art, opts, W, H, area); return; }
  tonesOf(l).forEach((t, n) => drawScreenTone(g, t, W, H, opts.scale, area, n ? `${l.id}:${n}` : l.id));
  const live = opts.live?.[l.id];
  const c = live ?? (art && !art.parked ? art.planes[l.id] : null);
  if (!c || !c.width) return;
  const image = opts.placement?.id === l.id ? opts.placement.image : l.image;
  // an outlined layer is drawn whole into its own canvas first (skipped mid-stroke for speed)
  if (l.outline && l.outline.width > 0 && !live) {
    const done = outlinedLayer(c, W, H, opts.scale, image, l.outline, String(art?.revs[l.id] ?? 0));
    if (done) { g.drawImage(done, 0, 0, W, H); return; }
  }
  // Show as tone: the layer's greys as halftone dots (the live stroke shows as painted)
  if (l.asTone && !live && drawLayerAsTone(g, l, c, String(art?.revs[l.id] ?? 0), W, H, opts.scale, image, area, drawLayerBitmap)) return;
  drawLayerBitmap(g, c, W, H, opts.scale, image);
}

/**
 * Clip to layer below: draw the layer and its base on scratch canvases and keep the layer only
 * where the base has paint. Returns false when the page is too big for scratch canvases, so the
 * caller draws the layer plainly.
 */
function drawClipped(g: CanvasRenderingContext2D, W: number, H: number, alpha: number, paintLayer: (c: CanvasRenderingContext2D) => void, paintBase: (c: CanvasRenderingContext2D) => void): boolean {
  const w = Math.ceil(W), h = Math.ceil(H);
  if (w < 1 || h < 1 || w * h > 40_000_000) return false;
  const scratch = makeCanvasLike(w, h);
  const sg = scratch.getContext('2d')!;
  paintLayer(sg);
  const base = makeCanvasLike(w, h);
  paintBase(base.getContext('2d')!);
  sg.globalCompositeOperation = 'destination-in';
  sg.drawImage(base, 0, 0);
  g.save();
  g.globalAlpha = alpha;
  g.drawImage(scratch, 0, 0, W, H);
  g.restore();
  scratch.width = 0;
  base.width = 0;
  return true;
}

/** Draw a group's layers bottom to top (`which` picks masked or over-frame layers). */
function drawLayers(g: CanvasRenderingContext2D, group: LayerGroup, art: PageArt | null, opts: RenderOptions, W: number, H: number, which: 'all' | 'framed' | 'over', area?: ToneArea): void {
  for (let i = group.layers.length - 1; i >= 0; i--) {
    const l = group.layers[i]!;
    if (which === 'framed' && l.overFrame) continue;
    if (which === 'over' && !l.overFrame) continue;
    if (!shows(l, group, opts)) continue;
    const alpha = l.opacity * group.opacity;
    const base = l.clipBelow ? clipBaseOf(group.layers, i) : null;
    // a clipped layer follows its base: when the base is hidden, so is the layer
    if (base && !shows(base, group, opts)) continue;
    opts.visitLayer?.(l, group);
    if (opts.onlyLayers && !opts.onlyLayers.has(l.id)) continue;
    if (base && drawClipped(g, W, H, alpha, (c) => drawLayerBody(c, l, group, art, opts, W, H, area), (c) => drawLayerBody(c, base, group, art, opts, W, H, area))) continue;
    g.globalAlpha = alpha;
    drawLayerBody(g, l, group, art, opts, W, H, area);
  }
  g.globalAlpha = 1;
}

/** Draw a page onto a context sized `page × scale`. */
export function renderPage(g: CanvasRenderingContext2D, page: Page, art: PageArt | null, opts: RenderOptions): void {
  const s = opts.scale;
  const W = page.widthIn * s;
  const H = page.heightIn * s;
  const frame = opts.frame !== false;
  const panels = opts.panels ?? derivePanels(page);
  g.save();
  const bleed = (opts.bleed ?? 0) * s;
  g.beginPath(); g.rect(-bleed, -bleed, W + bleed * 2, H + bleed * 2); g.clip();
  g.clearRect(0, 0, W, H);
  if (frame) drawPagePaper(g, page, panels, s, opts.whitePaper);
  g.imageSmoothingQuality = opts.smoothing ?? 'high';
  const bg = page.groups.filter((x) => x.kind === 'background');
  const panelGroups = page.groups.filter((x) => x.kind === 'panel');
  const over = page.groups.filter((x) => x.kind === 'over');
  for (const grp of bg) drawLayers(g, grp, art, opts, W, H, 'all');
  // panel groups, last first so the reading-order first panel is on top where groups overlap
  for (let i = panelGroups.length - 1; i >= 0; i--) {
    const grp = panelGroups[i]!;
    const panel = panelForGroup(panels, grp);
    if (panel?.transform) continue;
    g.save();
    if (grp.mask) {
      if (!panel) {
        g.restore();
        continue; // a masked group with no panel has nowhere to show
      }
      g.clip(panelPath(panel.pts, s));
    }
    drawLayers(g, grp, art, opts, W, H, 'framed', panel?.bbox);
    g.restore();
  }
  if (frame || opts.frameInk) drawGutters(g, page, s, { paper: frame, whitePaper: opts.whitePaper, panels });
  // the Gutters group: art in the gutters and margins (borderless pages), over the gutter paper
  for (const grp of page.groups.filter((x) => x.kind === 'gutter')) {
    if (!grp.layers.some((l) => shows(l, grp, opts))) continue;
    if (grp.mask) inGutterBands(g, page, s, W, H, (o) => drawLayers(o, grp, art, opts, W, H, 'all'));
    else drawLayers(g, grp, art, opts, W, H, 'all');
  }
  for (let i = panelGroups.length - 1; i >= 0; i--) if (!panelForGroup(panels, panelGroups[i]!)?.transform) drawLayers(g, panelGroups[i]!, art, opts, W, H, 'over');
  for (const panel of panelStack(panels)) {
    if (!panel.transform) continue;
    const groups = panelGroups.filter((group) => panelForGroup(panels, group) === panel);
    if (frame) paintPlacedFrame(g, page, panel, s, 'paper', opts.whitePaper);
    g.save();
    g.clip(placedPanelPath(page, panel, s));
    if (opts.knockoutPanels) {
      g.clearRect(-bleed, -bleed, W + bleed * 2, H + bleed * 2);
    }
    applyPanelTransform(g, panel, s);
    for (const group of groups) drawLayers(g, group, art, opts, W, H, 'framed');
    g.restore();
    if (frame || opts.frameInk) paintPlacedFrame(g, page, panel, s, 'ink');
    g.save();
    applyPanelTransform(g, panel, s);
    for (const group of groups) drawLayers(g, group, art, opts, W, H, 'over');
    g.restore();
  }
  for (const grp of over) drawLayers(g, grp, art, opts, W, H, 'all');
  // set text sits under the lettering, and travels with it in the lettering separation
  if (opts.balloons !== false) drawTypeFrames(g, page, s);
  if (opts.marks ?? opts.balloons !== false) drawMarks(g, page, s);
  if (opts.balloons !== false) drawBalloons(g, page, s, opts.sheet, opts.skipBalloon);
  if (opts.whiteBackground) {
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
  }
  g.restore();
}

/** A small rendering of a page (thumbnails, covers). */
export function renderThumb(page: Page, art: PageArt | null, widthPx: number, into?: HTMLCanvasElement, sheet?: LetterSheet): HTMLCanvasElement {
  const s = widthPx / page.widthIn;
  const c = into ?? document.createElement('canvas');
  c.width = Math.round(page.widthIn * s);
  c.height = Math.round(page.heightIn * s);
  renderPage(c.getContext('2d')!, page, art, { scale: s, printOnly: true, sheet });
  return c;
}
