import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_FRAMES, planAssets, planImport, readDopeJson, valueAt, type DopeFile } from './from2dope';
import { artworkProject } from './to2dope';
import { defaultCaption } from '../engine/lettering/spec';

/** 2Dope's source: the sibling checkout, or TWO_DOPE_DIR (a 2Dope worktree's root) when set. */
const TWO_DOPE = process.env.TWO_DOPE_DIR ? resolve(process.env.TWO_DOPE_DIR, 'src') : resolve(__dirname, '../../../../2Dope/beta/src');
const hasSchema = existsSync(resolve(TWO_DOPE, 'io/schema.ts'));
const hasComic = existsSync(resolve(TWO_DOPE, 'io/comicframes.ts'));

const still = <T>(value: T) => ({ value });
function layer(id: string, extra: Record<string, unknown> = {}, w = 100, h = 50) {
  return { id, name: id, kind: 'drawings', start: 0, in: 0, out: null, parent: null, visible: true, locked: false, label: 0, blend: 'normal',
    transform: { anchor: still([w / 2, h / 2]), position: still([w / 2, h / 2]), scale: still([100, 100]), rotation: still(0), opacity: still(100) }, ...extra };
}
function file(layers: unknown[], drawings: Record<string, unknown>, extra: Record<string, unknown> = {}): DopeFile {
  return readDopeJson(JSON.stringify({ format: '2dope', schema: 3, name: 'Shot', canvas: { width: 100, height: 50 }, fps: 12, main: 'c1', comps: { c1: { name: 'Shot', width: 100, height: 50, fps: 12, duration: null, background: null, layers }, ...((extra.comps as object) ?? {}) }, drawings }));
}
const d = (line: string | null, fill: string | null = null, vectors: unknown[] = []) => ({ num: 1, line, fill, vectors });

describe('2Dope → inkflo: reading a .2dope', () => {
  it('refuses what is not a 2Dope file', () => {
    expect(() => readDopeJson('{"format":"inkflo"}')).toThrow(/not a 2Dope/);
    expect(() => readDopeJson('nope')).toThrow(/not readable/);
  });

  it('a one-layer flipbook (Frames for a comic) gives a frame per drawing, labelled from its note', () => {
    const f = file([layer('L1', { exposures: [{ drawing: 'd1', length: 1, note: 'Frame 1' }, { drawing: 'd2', length: 3, note: 'Frame 5' }, { drawing: 'd1', length: 1 }] })],
      { d1: d(null, 'assets/a.png'), d2: d(null, 'assets/b.png') });
    const plan = planImport(f);
    expect(plan.frames.map((x) => x.label)).toEqual(['Frame 1', 'Frame 5']);
    expect(plan.frames[1]!.ops[0]!.planes).toEqual(['assets/b.png']);
    expect(plan.notes).toEqual([]);
    expect([...planAssets(plan)].sort()).toEqual(['assets/a.png', 'assets/b.png']);
  });

  it('a moving shot gives its first frame, through transforms, parents, opacity and nested comps', () => {
    const inner = { name: 'Walk', width: 100, height: 50, fps: 12, duration: 2, background: null, layers: [layer('W', { exposures: [{ drawing: 'd2', length: 2 }] })] };
    const f = file([
      layer('top', { exposures: [{ drawing: 'd1', length: 4 }], parent: 'P', transform: { anchor: still([0, 0]), position: still([10, 5]), scale: still([200, 200]), rotation: still(0), opacity: still(50) } }),
      { ...layer('P'), kind: 'null', transform: { anchor: still([0, 0]), position: { value: [0, 0], keys: [{ f: 0, v: [20, 0], in: { interp: 'linear' }, out: { interp: 'linear' } }, { f: 4, v: [40, 0], in: { interp: 'linear' }, out: { interp: 'linear' } }] }, scale: still([100, 100]), rotation: still(0), opacity: still(100) } },
      { ...layer('C'), kind: 'comp', comp: 'c2', play: 'loop' },
    ], { d1: d('assets/line.png', 'assets/fill.png'), d2: d('assets/walk.png') }, { comps: { c2: inner } });
    const plan = planImport(f);
    expect(plan.frames).toHaveLength(1);
    expect(plan.notes.join(' ')).toMatch(/first frame came in/);
    // bottom first: the nested comp, then the parented layer
    expect(plan.frames[0]!.ops[0]!.planes).toEqual(['assets/walk.png']);
    const top = plan.frames[0]!.ops[1]!;
    expect(top.planes).toEqual(['assets/fill.png', 'assets/line.png']); // Fill under Line
    expect(top.alpha).toBe(0.5);
    // parent at x 20 (frame 0), child at (10, 5) scaled 2×: drawing (0,0) → (30, 5)
    expect(top.matrix).toEqual([2, 0, 0, 2, 30, 5]);
  });

  it('eases like 2Dope: hold, linear and bezier keys', () => {
    const k = (out: object, inn: object) => ({ value: 0, keys: [{ f: 0, v: 0, in: inn, out }, { f: 10, v: 100, in: inn, out }] });
    expect(valueAt(k({ interp: 'linear' }, { interp: 'linear' }), 5, 0)).toBeCloseTo(50);
    expect(valueAt(k({ interp: 'hold' }, { interp: 'linear' }), 9, 0)).toBe(0);
    const eased = valueAt(k({ interp: 'bezier', slope: 0, influence: 0.4 }, { interp: 'bezier', slope: 0, influence: 0.4 }), 2, 0);
    expect(eased).toBeGreaterThan(0);
    expect(eased).toBeLessThan(20); // slow out
    expect(valueAt(k({ interp: 'bezier', slope: 0, influence: 0.4 }, { interp: 'bezier', slope: 0, influence: 0.4 }), 5, 0)).toBeCloseTo(50, 0);
  });

  it('never drops something silently: effects, captions, vectors, masks and blend modes are named', () => {
    const f = file([
      layer('Title', { caption: { text: 'Hello there' }, exposures: [{ drawing: 'd0', length: 1 }] }),
      layer('Ball', { exposures: [{ drawing: 'd1', length: 1 }], effects: [{ type: 'glow', enabled: true }, { type: 'blur', enabled: false }], blend: 'multiply' }),
      layer('Sketch', { exposures: [{ drawing: 'd2', length: 1 }], mask: 'd3' }),
    ], { d0: d(null), d1: d('assets/ball.png'), d2: d(null, null, [{}]), d3: d('assets/m.png') }, {});
    const notes = planImport({ ...f, schema: 99 }).notes.join('\n');
    expect(notes).toMatch(/Glow on “Ball”/);
    expect(notes).not.toMatch(/Blur/); // a switched-off effect is not a loss
    expect(notes).toMatch(/Frames for a comic/);
    expect(notes).toMatch(/Captions and titles stay in 2Dope \(“Hello there”\)/);
    expect(notes).toMatch(/Vector strokes are left out \(Sketch\)/);
    expect(notes).toMatch(/Masks.*Sketch/);
    expect(notes).toMatch(/Blend modes.*Ball/);
    expect(notes).toMatch(/newer 2Dope/);
  });

  it('caps the frames it brings in, and says so', () => {
    const exposures = Array.from({ length: MAX_FRAMES + 5 }, (_, i) => ({ drawing: `d${i}`, length: 1 }));
    const drawings = Object.fromEntries(exposures.map((e) => [e.drawing, d(`assets/${e.drawing}.png`)]));
    const plan = planImport(file([layer('L1', { exposures })], drawings));
    expect(plan.frames).toHaveLength(MAX_FRAMES);
    expect(plan.notes.join(' ')).toMatch(`first ${MAX_FRAMES} frames`);
  });

  it.skipIf(!hasComic)('reads the file 2Dope’s Frames for a comic writes', async () => {
    const { comicProjectFile } = (await import(/* @vite-ignore */ resolve(TWO_DOPE, 'io/comicframes.ts'))) as typeof import('./from2dope') & { comicProjectFile: (n: string, p: { path: string; label: string }[], w: number, h: number, fps: number) => unknown };
    const made = comicProjectFile('Walk · Shot', [{ path: 'assets/a.png', label: 'Frame 1' }, { path: 'assets/b.png', label: 'Frame 9' }], 320, 180, 12);
    const plan = planImport(readDopeJson(JSON.stringify(made)));
    expect(plan.artwork).toBe(true);
    expect(plan.frames.map((f) => [f.label, f.ops[0]!.planes[0]])).toEqual([['Frame 1', 'assets/a.png'], ['Frame 9', 'assets/b.png']]);
    expect(plan.frames[0]!.ops[0]!.matrix).toEqual([1, 0, 0, 1, 0, 0]);
    expect(plan.notes).toEqual([]);
  });
});

describe('inkflo → 2Dope artworks (This page, One panel)', () => {
  const layers = [
    { name: 'Maya: Too late.', art: { line: null, fill: null }, dialogue: 'Too late.', caption: { ...defaultCaption(220, 460, 'speech'), text: 'Too late.' } as unknown as Record<string, unknown> },
    { name: 'Ink', art: { line: 'assets/ink.png', fill: null }, opacity: 0.8, note: 'From inkflo, baked into the picture: Outline' },
    { name: 'Colour', art: { line: null, fill: 'assets/col.png' } },
    { name: 'Panel paper', art: { line: null, fill: 'assets/paper.png' }, locked: true, action: 'Rooftop, night.' },
  ];
  const project = artworkProject('Book · Page 1 · Panel 2', layers, { width: 300, height: 200 }, [100, 400], { fps: 24, seconds: 2 });

  it('is an artwork: one asset comp, no camera, a layer per inkflo layer, top first', () => {
    const art = project.comps[project.main]! as typeof project.comps[string] & { asset?: boolean };
    expect(art.asset).toBe(true);
    expect(art.layers.map((l) => l.name)).toEqual(['Maya: Too late.', 'Ink', 'Colour', 'Panel paper']);
    expect(art.layers.some((l) => l.kind === 'camera')).toBe(false);
    expect(art.duration).toBe(48);
    expect(project.canvas).toEqual({ width: 300, height: 200 });
  });

  it('keeps layer opacity live, notes baked looks, and moves page-placed captions into the panel', () => {
    const [cap, ink, colour, paper] = project.comps.art!.layers;
    expect(ink!.transform.opacity.value).toBe(80);
    expect(ink!.exposures![0]!.note).toMatch(/Outline/);
    expect(project.drawings[colour!.exposures![0]!.drawing]!.fill).toBe('assets/col.png');
    expect(paper!.locked).toBe(true);
    expect(paper!.exposures![0]!.action).toBe('Rooftop, night.');
    expect(cap!.caption).toBeTruthy();
    expect(cap!.transform.position.value).toEqual([-100, -400]);
    expect(project.schema).toBe(10); // live captions need a 2Dope that reads format 10
  });

  it.skipIf(!hasSchema)('passes 2Dope’s own validator, and reads back here as one frame with the layers in order', async () => {
    const { validateProjectFile } = (await import(/* @vite-ignore */ resolve(TWO_DOPE, 'io/schema.ts'))) as { validateProjectFile: (v: unknown) => { comps: Record<string, { asset?: boolean; layers: { name: string }[] }> } };
    const parsed = validateProjectFile(JSON.parse(JSON.stringify(project)));
    expect(parsed.comps.art!.asset).toBe(true);
    expect(parsed.comps.art!.layers.map((l) => l.name)).toEqual(['Maya: Too late.', 'Ink', 'Colour', 'Panel paper']);
    // and back into inkflo: the caption is named, the rest drawn bottom to top
    const plan = planImport(readDopeJson(JSON.stringify(project)));
    expect(plan.frames[0]!.ops.map((o) => o.planes)).toEqual([['assets/paper.png'], ['assets/col.png'], ['assets/ink.png']]);
    expect(plan.frames[0]!.ops[2]!.alpha).toBeCloseTo(0.8);
    expect(plan.notes.join(' ')).toMatch(/Captions/);
  });
});
