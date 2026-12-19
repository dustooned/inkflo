/**
 * 2Dope → inkflo: read a `.2dope` file (a 2Dope project, or a My Assets artwork) as pictures for
 * a panel.
 *
 * The shared unit between the two apps is the `.2dope` artwork: a normal 2Dope project whose main
 * comp is marked `asset: true`. 2Dope's Export → "Frames for a comic" writes one with a drawing
 * per chosen frame, already rendered with every effect, so it comes in exactly as it looked. Any
 * other `.2dope` (a whole project, a My Assets download) is composed here from its drawing
 * planes; what inkflo cannot draw (effects, captions, vector strokes, movies, masks, blend modes)
 * is listed in `notes` so the student is told, never left guessing.
 *
 * This module is pure: it plans what to draw. `io/from2dopecanvas.ts` draws it in the browser.
 * Format reference: 2Dope `docs/project-format.md` ("project.json", "How a frame is built").
 */

/** The newest 2Dope schema this reader knows. Newer files may still open; a note says so. */
export const KNOWN_2DOPE_SCHEMA = 12;
/** Most frames brought in from one file (each becomes a book image). */
export const MAX_FRAMES = 48;

export type Mat = [number, number, number, number, number, number];
type Vec2 = [number, number];

interface Side { interp?: string; slope?: number; influence?: number }
interface Key<T> { f: number; v: T; in?: Side; out?: Side }
interface Prop<T> { value: T; keys?: Key<T>[] }

interface DopeLayer {
  id: string;
  name?: string;
  kind: string;
  start?: number;
  in?: number;
  out?: number | null;
  parent?: string | null;
  visible?: boolean;
  guide?: boolean;
  blend?: string;
  transform?: { anchor?: Prop<Vec2>; position?: Prop<Vec2>; scale?: Prop<Vec2>; rotation?: Prop<number>; opacity?: Prop<number> };
  exposures?: { drawing: string; length: number; note?: string; action?: string; dialogue?: string }[];
  play?: string;
  speed?: number;
  single?: number;
  comp?: string;
  zoom?: Prop<number>;
  caption?: { text?: string };
  title?: unknown;
  video?: unknown;
  mask?: string;
  clip?: boolean;
  parts?: Record<string, { visible?: boolean } | undefined>;
  effects?: { type: string; enabled?: boolean }[];
}
interface DopeComp { name?: string; width: number; height: number; fps?: number; duration?: number | null; background?: string | null; asset?: boolean; layers: DopeLayer[] }
export interface DopeFile {
  format: '2dope';
  schema: number;
  name?: string;
  canvas: { width: number; height: number };
  fps?: number;
  main: string;
  comps: Record<string, DopeComp>;
  drawings: Record<string, { line: string | null; fill: string | null; vectors?: unknown[] }>;
}

/** One layer's pictures, drawn together and then put down at `alpha`. */
export interface DrawOp {
  /** Asset paths in drawing order (Fill, then Line). */
  planes: string[];
  /** Drawing pixels → frame pixels. */
  matrix: Mat;
  alpha: number;
}
export interface FramePlan { label: string; ops: DrawOp[] }
export interface ImportPlan {
  name: string;
  width: number;
  height: number;
  background: string | null;
  frames: FramePlan[];
  /** Plain-word notes on what did not come across, for the student. */
  notes: string[];
  /** True when the file is a 2Dope artwork (My Assets, Frames for a comic). */
  artwork: boolean;
}

/** 2Dope's effect names as its Effects panel shows them (unknown types show their id). */
const EFFECT_NAMES: Record<string, string> = {
  boil: 'Line boil', roughen: 'Roughen', grain: 'Grain', blur: 'Blur', texture: 'Texture', turbulence: 'Turbulence',
  dither: 'Dither', shadow: 'Drop shadow', glow: 'Glow', dirblur: 'Directional blur', radialblur: 'Radial blur',
  posterize: 'Posterize', mosaic: 'Mosaic', edges: 'Edges', threshold: 'Threshold', twirl: 'Twirl', mirror: 'Mirror',
  offset: 'Offset', wave: 'Wave', fringe: 'Colour fringe', tv: 'TV lines', vignette: 'Vignette', echo: 'Echo',
  motionblur: 'Motion blur', fill: 'Fill colour', outline: 'Outline', blinds: 'Blinds', kaleido: 'Kaleidoscope', soundwave: 'Sound wave',
};
export const effectName = (type: string): string => EFFECT_NAMES[type] ?? type;

/** Parse and sanity-check `project.json`. Throws a readable error. */
export function readDopeJson(text: string): DopeFile {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('This .2dope file’s project.json is not readable.'); }
  const f = raw as Partial<DopeFile>;
  if (!f || f.format !== '2dope') throw new Error('This is not a 2Dope file.');
  if (typeof f.main !== 'string' || !f.comps || typeof f.comps !== 'object' || !f.comps[f.main]) throw new Error('This 2Dope file has no main shot.');
  if (!f.drawings || typeof f.drawings !== 'object') throw new Error('This 2Dope file has no drawings.');
  const main = f.comps[f.main]!;
  if (!(main.width > 0 && main.height > 0 && main.width <= 8192 && main.height <= 8192)) throw new Error('This 2Dope shot has a size inkflo cannot use.');
  if (!f.canvas || !(f.canvas.width > 0)) f.canvas = { width: main.width, height: main.height };
  if (typeof f.schema !== 'number') f.schema = 3;
  return f as DopeFile;
}

// ---------------------------------------------------------------------------------------------
// matrices and keys (2Dope "How a frame is built")

export const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];
export function mul(a: Mat, b: Mat): Mat {
  return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
}
const translate = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
const scaling = (x: number, y: number): Mat => [x, 0, 0, y, 0, 0];
function rotating(deg: number): Mat {
  const r = (deg * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
}

/** Progress 0–1 between two keys at `u` (0–1 of the time between them), as 2Dope eases. */
function progress(a: Key<unknown>, b: Key<unknown>, u: number): number {
  const out = a.out?.interp ?? 'linear', inn = b.in?.interp ?? 'linear';
  if (out === 'hold') return 0;
  if (out === 'linear' && inn === 'linear') return u;
  // Blender handles on a 0–1 square: A's right handle and B's left handle
  const ia = out === 'bezier' ? (a.out?.influence ?? 1 / 3) : 1 / 3, sa = out === 'bezier' ? (a.out?.slope ?? 1) : 1;
  const ib = inn === 'bezier' ? (b.in?.influence ?? 1 / 3) : 1 / 3, sb = inn === 'bezier' ? (b.in?.slope ?? 1) : 1;
  const x1 = ia, y1 = sa * ia, x2 = 1 - ib, y2 = 1 - sb * ib;
  const bez = (t: number, p1: number, p2: number) => 3 * (1 - t) * (1 - t) * t * p1 + 3 * (1 - t) * t * t * p2 + t * t * t;
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (bez(m, x1, x2) < u) lo = m; else hi = m; }
  return bez((lo + hi) / 2, y1, y2);
}

export function valueAt<T extends number | Vec2>(p: Prop<T> | undefined, f: number, fallback: T): T {
  if (!p) return fallback;
  const keys = p.keys;
  if (!keys?.length) return p.value ?? fallback;
  if (f <= keys[0]!.f) return keys[0]!.v;
  const last = keys[keys.length - 1]!;
  if (f >= last.f) return last.v;
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1]!.f <= f) i++;
  const a = keys[i]!, b = keys[i + 1]!;
  const t = progress(a, b, (f - a.f) / Math.max(1e-9, b.f - a.f));
  if (typeof a.v === 'number') return (a.v + ((b.v as number) - a.v) * t) as T;
  const av = a.v as Vec2, bv = b.v as Vec2;
  return [av[0] + (bv[0] - av[0]) * t, av[1] + (bv[1] - av[1]) * t] as T;
}

function localMatrix(l: DopeLayer, lf: number, w: number, h: number): Mat {
  const t = l.transform ?? {};
  const [ax, ay] = valueAt<Vec2>(t.anchor, lf, [w / 2, h / 2]);
  const [px, py] = valueAt<Vec2>(t.position, lf, [w / 2, h / 2]);
  const [sx, sy] = valueAt<Vec2>(t.scale, lf, [100, 100]);
  const rot = valueAt<number>(t.rotation, lf, 0);
  return mul(mul(mul(translate(px, py), rotating(rot)), scaling(sx / 100, sy / 100)), translate(-ax, -ay));
}

function worldMatrix(c: DopeComp, l: DopeLayer, frame: number): Mat {
  let m = localMatrix(l, frame - (l.start ?? 0), c.width, c.height);
  const seen = new Set([l.id]);
  let p = l.parent;
  while (p && !seen.has(p)) {
    seen.add(p);
    const pl = c.layers.find((x) => x.id === p);
    if (!pl) break;
    m = mul(localMatrix(pl, frame - (pl.start ?? 0), c.width, c.height), m);
    p = pl.parent;
  }
  return m;
}

function cameraMatrix(c: DopeComp, frame: number): Mat {
  const cam = c.layers.find((l) => l.kind === 'camera' && l.visible !== false && active(l, frame));
  if (!cam) return IDENTITY;
  const lf = frame - (cam.start ?? 0);
  const [px, py] = valueAt<Vec2>(cam.transform?.position, lf, [c.width / 2, c.height / 2]);
  const rot = valueAt<number>(cam.transform?.rotation, lf, 0);
  const z = valueAt<number>(cam.zoom, lf, 100) / 100;
  return mul(mul(mul(translate(c.width / 2, c.height / 2), scaling(z, z)), rotating(-rot)), translate(-px, -py));
}

const active = (l: DopeLayer, frame: number) => frame >= (l.in ?? 0) && (l.out === null || l.out === undefined || frame < l.out);

// ---------------------------------------------------------------------------------------------
// planning

function totalLength(l: DopeLayer): number {
  return (l.exposures ?? []).reduce((s, e) => s + Math.max(0, e.length | 0), 0);
}

/** Which content frame a layer shows at layer frame `lf`, or null when it has ended. */
function contentFrame(l: DopeLayer, lf: number, length: number, fpsRatio = 1): number | null {
  if (length <= 0) return null;
  if (l.play === 'single') return Math.max(0, Math.min(length - 1, l.single ?? 0));
  const cf = Math.floor(lf * (l.speed ?? 1) * fpsRatio);
  if (cf < 0) return null;
  if (l.play === 'loop') return cf % length;
  if (l.play === 'pingpong') { const p = Math.max(1, 2 * length - 2); const m = cf % p; return m < length ? m : p - m; }
  if (cf >= length) return l.out !== null && l.out !== undefined ? length - 1 : null;
  return cf;
}

function exposureAt(l: DopeLayer, cf: number): string | null {
  let t = 0;
  for (const e of l.exposures ?? []) { t += Math.max(0, e.length | 0); if (cf < t) return e.drawing; }
  return null;
}

function compLength(file: DopeFile, id: string, depth = 0): number {
  const c = file.comps[id];
  if (!c) return 0;
  if (typeof c.duration === 'number' && c.duration > 0) return c.duration;
  if (depth > 8) return 1;
  let n = 1;
  for (const l of c.layers) {
    const len = l.kind === 'drawings' ? totalLength(l) : l.kind === 'comp' && l.comp ? compLength(file, l.comp, depth + 1) : 0;
    n = Math.max(n, typeof l.out === 'number' ? l.out : (l.start ?? 0) + len);
  }
  return n;
}

/** Collects what the import leaves out, once per kind, in plain words. */
class Notes {
  private seen = new Map<string, Set<string>>();
  add(kind: string, what = ''): void {
    let s = this.seen.get(kind);
    if (!s) this.seen.set(kind, (s = new Set()));
    if (what) s.add(what);
  }
  list(): string[] {
    const out: string[] = [];
    const names = (k: string) => [...(this.seen.get(k) ?? [])].slice(0, 6).join(', ');
    for (const k of this.seen.keys()) {
      const n = names(k);
      const on = n ? ` (${n})` : '';
      switch (k) {
        case 'effects': out.push(`2Dope effects are not drawn here: ${n}. Use Export → Frames for a comic in 2Dope to bring them in exactly as they look.`); break;
        case 'caption': out.push(`Captions and titles stay in 2Dope${on}. Letter them in inkflo’s Caption desk.`); break;
        case 'vectors': out.push(`Vector strokes are left out${on}. Use Frames for a comic in 2Dope, or flatten the vector layer there first.`); break;
        case 'video': out.push(`Movie layers are left out${on}.`); break;
        case 'mask': out.push(`Masks and clipping are ignored${on}, so masked art shows whole.`); break;
        case 'blend': out.push(`Blend modes come in as Normal${on}.`); break;
        case 'parts': out.push(`Line and Colour part settings (tint, offset, opacity) are ignored${on}.`); break;
        case 'frames': out.push(`Only the first ${MAX_FRAMES} frames came in.`); break;
        case 'first': out.push('This shot moves, so its first frame came in. In 2Dope, Export → Frames for a comic picks other frames or a range.'); break;
        case 'schema': out.push(`This file is from a newer 2Dope${on}. Anything newer than inkflo knows about may be missing.`); break;
        default: out.push(k + on);
      }
    }
    return out;
  }
}

function planFrame(file: DopeFile, compId: string, frame: number, base: Mat, alpha: number, notes: Notes, ops: DrawOp[], depth: number): void {
  const c = file.comps[compId];
  if (!c || depth > 8) return;
  const view = mul(base, cameraMatrix(c, frame));
  for (let i = c.layers.length - 1; i >= 0; i--) {
    const l = c.layers[i]!;
    if (l.visible === false || l.guide || l.kind === 'camera' || l.kind === 'null' || !active(l, frame)) continue;
    const name = l.name ?? l.id;
    const live = (l.effects ?? []).filter((e) => e.enabled !== false);
    if (live.length) notes.add('effects', [...new Set(live.map((e) => effectName(e.type)))].join(' + ') + ` on “${name}”`);
    if (l.blend && l.blend !== 'normal') notes.add('blend', name);
    if (l.mask || l.clip) notes.add('mask', name);
    if (l.caption || l.title) { notes.add('caption', l.caption?.text ? `“${l.caption.text.slice(0, 24)}”` : name); if (l.kind === 'drawings' && !l.exposures?.length) continue; }
    if (l.video) { notes.add('video', name); continue; }
    const a = alpha * Math.max(0, Math.min(1, valueAt<number>(l.transform?.opacity, frame - (l.start ?? 0), 100) / 100));
    if (a <= 0) continue;
    const m = mul(view, worldMatrix(c, l, frame));
    const lf = frame - (l.start ?? 0);
    if (l.kind === 'drawings') {
      if (l.caption || l.title) continue; // a caption's drawing is its balloon art, drawn by 2Dope only
      const cf = contentFrame(l, lf, totalLength(l));
      const id = cf === null ? null : exposureAt(l, cf);
      const d = id ? file.drawings[id] : null;
      if (!d) continue;
      if (d.vectors?.length) notes.add('vectors', name);
      if (l.parts && Object.keys(l.parts).length) notes.add('parts', name);
      const planes = [l.parts?.fill?.visible === false ? null : d.fill, l.parts?.line?.visible === false ? null : d.line].filter((p): p is string => !!p);
      if (planes.length) ops.push({ planes, matrix: m, alpha: a });
    } else if (l.kind === 'comp' && l.comp && file.comps[l.comp]) {
      const inner = file.comps[l.comp]!;
      const ratio = (inner.fps ?? file.fps ?? 12) / (c.fps ?? file.fps ?? 12);
      const cf = contentFrame(l, lf, compLength(file, l.comp, depth + 1), ratio);
      if (cf === null) continue;
      planFrame(file, l.comp, cf, m, a, notes, ops, depth + 1);
    }
  }
}

/**
 * The frames to bring in. A shot that is one plain drawing layer (a flipbook, or a 2Dope "Frames
 * for a comic" file) gives each drawing as a frame; anything else gives its first frame.
 */
export function planImport(file: DopeFile, name = file.name ?? '2Dope'): ImportPlan {
  const notes = new Notes();
  if (file.schema > KNOWN_2DOPE_SCHEMA) notes.add('schema', `schema ${file.schema}`);
  const main = file.comps[file.main]!;
  const frames: FramePlan[] = [];
  const shown = main.layers.filter((l) => l.visible !== false && !l.guide && l.kind !== 'camera');
  const only = shown.length === 1 ? shown[0]! : null;
  const keyed = (l: DopeLayer) => Object.values(l.transform ?? {}).some((p) => (p as Prop<unknown> | undefined)?.keys?.length);
  const cameraMoves = main.layers.some((l) => l.kind === 'camera' && (keyed(l) || !!l.zoom?.keys?.length));
  if (only && only.kind === 'drawings' && !only.caption && !only.title && !only.video && !keyed(only) && !cameraMoves && (only.exposures?.length ?? 0) > 1) {
    const seen = new Set<string>();
    let at = 0;
    for (const e of only.exposures!) {
      const start = at;
      at += Math.max(0, e.length | 0);
      if (seen.has(e.drawing) || e.length <= 0) continue;
      seen.add(e.drawing);
      if (frames.length >= MAX_FRAMES) { notes.add('frames'); break; }
      const ops: DrawOp[] = [];
      planFrame(file, file.main, (only.start ?? 0) + start, IDENTITY, 1, notes, ops, 0);
      frames.push({ label: e.note?.trim() || `Frame ${start + 1}`, ops });
    }
  } else {
    if (compLength(file, file.main) > 1) notes.add('first');
    const ops: DrawOp[] = [];
    planFrame(file, file.main, 0, IDENTITY, 1, notes, ops, 0);
    frames.push({ label: 'Frame 1', ops });
  }
  return { name, width: main.width, height: main.height, background: main.background ?? null, frames, notes: notes.list(), artwork: !!main.asset };
}

/** Every asset path the plan reads. */
export function planAssets(plan: ImportPlan): Set<string> {
  const out = new Set<string>();
  for (const f of plan.frames) for (const op of f.ops) for (const p of op.planes) out.add(p);
  return out;
}
