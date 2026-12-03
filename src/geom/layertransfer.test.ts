import { describe, expect, it } from 'vitest';
import { newLayer, newPage, type Pt } from '../doc/model';
import { applyPoint, type Mat } from '../engine/core/selxform';
import { derivePanels, presetCuts, type Panel } from './carve';
import { syncGroups } from './groups';
import { applyLayerTransfer, planLayerTransfer, type LayerTransferResult } from './layertransfer';

function setup() {
  const page = newPage(0); page.cuts = presetCuts(page, 'grid4');
  const panels = derivePanels(page); syncGroups(page, panels);
  const [source, target] = page.groups.filter(g => g.kind === 'panel');
  const layer = newLayer('ink'); layer.id = 'moving';
  layer.strokes = [{ pts: [{ x: .7, y: .8 }, { x: 1.3, y: 1.2 }], w: .03, brushId: 'g-pen', seed: 1,
    pressure: [.3, .8], tiltX: [10, 25], tiltY: [2, 5], time: [0, 53], timeDpi: 300 }];
  source!.layers = [layer];
  return { page, panels, source: source!, target: target!, layer };
}
const plan = (r: LayerTransferResult) => { expect(r.error).toBeUndefined(); return r.plan!; };
const fail = (r: LayerTransferResult, text: RegExp) => { expect(r.plan).toBeUndefined(); expect(r.error).toMatch(text); };
const identity: Mat = [1, 0, 0, 1, 0, 0];
function transformed(panel: Panel, matrix: Mat): Panel {
  const map = (p: Pt): Pt => { const [x, y] = applyPoint(matrix, p.x, p.y); return { x, y }; };
  const pts = panel.pts.map(map);
  return { ...panel, source: panel, pts, centroid: map(panel.centroid), bbox: { x0: Math.min(...pts.map(p => p.x)), y0: Math.min(...pts.map(p => p.y)), x1: Math.max(...pts.map(p => p.x)), y1: Math.max(...pts.map(p => p.y)) },
    transform: { at: { x: .1, y: .1 }, matrix: [...matrix] } as NonNullable<Panel['transform']> };
}

describe('layer transfer planning', () => {
  it('keeps all layer types byte-for-byte when coordinate systems match, changing only ownership and destination stack', () => {
    for (const kind of ['raster', 'vector', 'image', 'tone'] as const) {
      const { page, panels, source, target, layer } = setup();
      if (kind === 'vector') layer.vector = true;
      if (kind === 'image') layer.image = { x: 1, y: 1, width: 1, height: .8, rotation: 32, pixelWidth: 100, pixelHeight: 80, credit: 'Student', cutout: [{ x: -.4, y: -.4 }, { x: .4, y: -.4 }, { x: 0, y: .4 }] };
      if (kind === 'tone') layer.screenTone = { shape: 'dot', frequency: 50, density: .2, angle: 45, color: '#000000' };
      const below = newLayer('colour'); target.layers.push(below);
      const original = structuredClone(layer);
      const next = plan(planLayerTransfer(page, panels, layer.id, target.id, 'keep'));
      expect(next.layer).toEqual(original); expect(next.matrix).toEqual(identity); expect(next.pixels).toBe(false);
      applyLayerTransfer(page, next);
      expect(source.layers).toEqual([]); expect(target.layers.map(l => l.id)).toEqual([layer.id, below.id]);
      expect(target.layers[0]).toEqual(original);
    }
  });

  it('centres a painted layer through the existing pixel-transform contract without rewriting captured samples', () => {
    const { page, panels, target, layer } = setup(), before = structuredClone(page);
    const bounds = { x0: .6, y0: .7, x1: 1.4, y1: 1.3 };
    const next = plan(planLayerTransfer(page, panels, layer.id, target.id, 'centre', bounds));
    expect(next.pixels).toBe(true);
    expect(next.layer.strokes).toEqual(layer.strokes);
    const operation = next.layer.pixelTransforms![0]!;
    expect(operation).toMatchObject({ strokes: 1, fills: 0 });
    expect('matrix' in operation && operation.matrix).toEqual(next.matrix);
    const targetCentre = panels[1]!.centroid;
    expect(applyPoint(next.matrix, 1, 1)).toEqual([targetCentre.x, targetCentre.y]);
    expect(page, 'planning is isolated from live artwork').toEqual(before);
  });

  it('compensates a moved and rotated source panel for images while preserving image crop and credit', () => {
    const { page, panels, target, layer } = setup();
    layer.image = { x: 1, y: 1, width: .8, height: .4, rotation: 20, pixelWidth: 400, pixelHeight: 200, credit: 'Student', edge: { width: .02, color: '#ffffff' }, cutout: [{ x: -.4, y: -.4 }, { x: .4, y: -.4 }, { x: 0, y: .4 }] };
    panels[0] = transformed(panels[0]!, [0, 2, -2, 0, 5, 1]);
    const next = plan(planLayerTransfer(page, panels, layer.id, target.id, 'keep'));
    expect(next.layer.image).toMatchObject({ x: 3, y: 3, width: 1.6, height: .8, rotation: 110, pixelWidth: 400, pixelHeight: 200, credit: 'Student', edge: { width: .04, color: '#ffffff' }, cutout: layer.image.cutout });
    expect(next.pixels).toBe(false);
  });

  it('rebases an image into a transformed destination while keeping its visual page position', () => {
    const { page, panels, target, layer } = setup();
    layer.image = { x: 1.2, y: 1.5, width: .8, height: .4, rotation: 0, pixelWidth: 400, pixelHeight: 200 };
    const matrix: Mat = [0, 2, -2, 0, 7, 1]; panels[1] = transformed(panels[1]!, matrix);
    const next = plan(planLayerTransfer(page, panels, layer.id, target.id, 'keep'));
    const at = applyPoint(matrix, next.layer.image!.x, next.layer.image!.y);
    expect(at[0]).toBeCloseTo(1.2); expect(at[1]).toBeCloseTo(1.5);
    expect(next.layer.image!.width * 2).toBeCloseTo(.8);
    expect(next.layer.image!.rotation).toBeCloseTo(-90);
  });

  it('centres plain vectors and keeps all non-geometric stroke channels', () => {
    const { page, panels, target, layer } = setup(); layer.vector = true;
    const next = plan(planLayerTransfer(page, panels, layer.id, target.id, 'centre'));
    const a = next.layer.strokes[0]!;
    expect((a.pts[0]!.x + a.pts[1]!.x) / 2).toBeCloseTo(panels[1]!.centroid.x);
    expect((a.pts[0]!.y + a.pts[1]!.y) / 2).toBeCloseTo(panels[1]!.centroid.y);
    expect({ ...a, pts: [] }).toEqual({ ...layer.strokes[0]!, pts: [] });
  });

  it('refuses clipped layers and their bases rather than changing clipping relationships', () => {
    const { page, panels, source, target, layer } = setup();
    layer.clipBelow = true; fail(planLayerTransfer(page, panels, layer.id, target.id, 'keep'), /clipping/);
    delete layer.clipBelow;
    const above = newLayer('colour'); above.clipBelow = true; source.layers.unshift(above);
    fail(planLayerTransfer(page, panels, layer.id, target.id, 'keep'), /clipping/);
    source.layers.shift(); layer.clipToFill = true;
    fail(planLayerTransfer(page, panels, layer.id, target.id, 'keep'), /clipping/);
  });

  it('protects fill replay dependencies in both the moving layer and reference-dependent sibling layers', () => {
    const { page, panels, target, layer } = setup();
    layer.fills = [{ at: { x: 1, y: 1 }, color: '#ffffff', gap: 0 }];
    fail(planLayerTransfer(page, panels, layer.id, target.id, 'keep'), /replayable fills/);
    layer.fills = [];
    const colour = newLayer('colour'); colour.fills = [{ at: { x: 1, y: 1 }, color: '#ffffff', gap: 0 }]; target.layers.push(colour);
    fail(planLayerTransfer(page, panels, layer.id, target.id, 'keep'), /Other fills/);
    layer.fillRef = false;
    expect(planLayerTransfer(page, panels, layer.id, target.id, 'keep').error).toBeUndefined();
  });

  it('refuses transformations that cannot retain current tone or styled-vector appearance', () => {
    const { page, panels, target, layer } = setup();
    layer.screenTone = { shape: 'dot', frequency: 50, density: .2, angle: 45, color: '#000000' };
    fail(planLayerTransfer(page, panels, layer.id, target.id, 'centre'), /pattern phase/);
    delete layer.screenTone; layer.vector = true; layer.strokes[0]!.styledVector = true;
    fail(planLayerTransfer(page, panels, layer.id, target.id, 'centre'), /vector appearance/);
  });

  it('guards all-visible fill walls across the page even when the moving layer is not a fill reference', () => {
    const { page, panels, target, layer } = setup(); layer.fillRef = false;
    const distant = page.groups.filter(g => g.kind === 'panel')[3]!;
    const colour = newLayer('colour'); colour.fills = [{ at: { x: 4, y: 6 }, color: '#ffffff', gap: 0, refer: 'all' }]; distant.layers.push(colour);
    fail(planLayerTransfer(page, panels, layer.id, target.id, 'keep'), /Other fills/);
    layer.image = { x: 1, y: 1, width: 1, height: 1, rotation: 0, pixelWidth: 100, pixelHeight: 100 };
    expect(planLayerTransfer(page, panels, layer.id, target.id, 'keep').error).toBeUndefined();
  });

  it('guards page-wide reference dependencies when moving into or out of Background', () => {
    const { page, panels, source, target, layer } = setup();
    const background = page.groups.find(g => g.kind === 'background')!;
    const distant = page.groups.filter(g => g.kind === 'panel')[3]!;
    const colour = newLayer('colour'); colour.fills = [{ at: { x: 4, y: 6 }, color: '#ffffff', gap: 0 }]; distant.layers.push(colour);
    fail(planLayerTransfer(page, panels, layer.id, background.id, 'keep'), /Other fills/);
    source.layers = []; background.layers.push(layer);
    fail(planLayerTransfer(page, panels, layer.id, target.id, 'keep'), /Other fills/);
    layer.fillRef = false;
    expect(planLayerTransfer(page, panels, layer.id, target.id, 'keep').error).toBeUndefined();
  });

  it('protects source and destination tone masks when moving a colour layer or placed image', () => {
    const { page, panels, source, target, layer } = setup(); layer.type = 'colour';
    const tone = newLayer('tone'); tone.screenTone = { shape: 'dot', frequency: 50, density: .2, angle: 45, color: '#000000' }; tone.clipToFill = true;
    source.layers.unshift(tone);
    fail(planLayerTransfer(page, panels, layer.id, target.id, 'keep'), /clipping/);
    source.layers.shift(); target.layers.push(tone);
    layer.image = { x: 1, y: 1, width: 1, height: 1, rotation: 0, pixelWidth: 100, pixelHeight: 100 };
    fail(planLayerTransfer(page, panels, layer.id, target.id, 'keep'), /clipping/);
    delete tone.clipToFill;
    expect(planLayerTransfer(page, panels, layer.id, target.id, 'keep').error).toBeUndefined();
  });

  it('moves an empty raster layer without introducing the imported-bitmap replay marker', () => {
    const { page, panels, target, layer } = setup(); layer.strokes = [];
    const next = plan(planLayerTransfer(page, panels, layer.id, target.id, 'centre', { x0: 1, y0: 1, x1: 1, y1: 1 }));
    expect(next.pixels).toBe(false);
    expect(next.layer.pixelTransforms).toBeUndefined();
    expect(next.layer).toEqual(layer);
    applyLayerTransfer(page, next);
    expect(target.layers[0]!.id).toBe(layer.id);
  });

  it('refuses unloaded or clipped-off raster moves and locks without mutating the page', () => {
    const { page, panels, source, target, layer } = setup();
    fail(planLayerTransfer(page, panels, layer.id, target.id, 'centre'), /not loaded/);
    fail(planLayerTransfer(page, panels, layer.id, target.id, 'centre', { x0: 0, y0: 0, x1: page.widthIn, y1: page.heightIn }), /cut pixels off/);
    for (const object of [layer, source, target]) {
      object.locked = true;
      fail(planLayerTransfer(page, panels, layer.id, target.id, 'keep'), /Unlock/);
      object.locked = false;
    }
    fail(planLayerTransfer(page, panels, layer.id, source.id, 'keep'), /different panel/);
    fail(planLayerTransfer(page, panels, layer.id, 'missing', 'keep'), /no longer available/);
  });
});
