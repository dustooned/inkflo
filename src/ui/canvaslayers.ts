import type { Layer, LayerGroup, Pt } from '../doc/model';
import { makeCanvas } from '../io/canvasops';
import { renderPage, type RenderOptions } from '../render/page';
import type { DeskCtx } from './desk';

export interface CanvasLayer { layer: Layer; group: LayerGroup }
export interface CanvasLayerBounds { x0: number; y0: number; x1: number; y1: number }

export function canvasLayerBounds(ctx: DeskCtx, id: string, types?: RenderOptions['types']): CanvasLayerBounds | null {
  const scale = Math.min(Math.max(24, Math.min(64, ctx.scale())), Math.sqrt(1_000_000 / (ctx.page.widthIn * ctx.page.heightIn)));
  const c = makeCanvas(Math.ceil(ctx.page.widthIn * scale), Math.ceil(ctx.page.heightIn * scale));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  renderPage(g, ctx.page, ctx.art, { scale, frame: false, knockoutPanels: true, balloons: false, marks: false, panels: ctx.panels(), onlyLayers: new Set([id]), types });
  const pixels = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (pixels[(y * c.width + x) * 4 + 3]! > 4) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = y;
  }
  c.width = c.height = 0;
  return x1 < 0 ? null : { x0: x0 / scale, y0: y0 / scale, x1: (x1 + 1) / scale, y1: (y1 + 1) / scale };
}

/** Tap-only sampling through the page renderer: alpha, masks, panel transforms and clipping agree. */
export function canvasLayersAt(ctx: DeskCtx, at: Pt, types?: RenderOptions['types'], options: { limit?: number; unlockedOnly?: boolean } = {}): CanvasLayer[] {
  const scale = Math.min(Math.max(24, Math.min(96, ctx.scale())), Math.sqrt(1_000_000 / (ctx.page.widthIn * ctx.page.heightIn)));
  const canvas = makeCanvas(7, 7), g = canvas.getContext('2d', { willReadFrequently: true })!;
  const order: CanvasLayer[] = [];
  const opts: RenderOptions = { scale, frame: false, knockoutPanels: true, balloons: false, marks: false, panels: ctx.panels(), types };
  const position = () => g.setTransform(1, 0, 0, 1, 3 - at.x * scale, 3 - at.y * scale);
  position();
  renderPage(g, ctx.page, ctx.art, { ...opts, onlyLayers: new Set(), visitLayer: (layer, group) => order.push({ layer, group }) });
  const hits: CanvasLayer[] = [];
  const seen = new Set<string>();
  for (const item of order.reverse()) {
    if (seen.has(item.layer.id)) continue;
    seen.add(item.layer.id);
    if (options.unlockedOnly && (item.layer.locked || item.group.locked)) continue;
    g.resetTransform(); g.clearRect(0, 0, 7, 7); position();
    renderPage(g, ctx.page, ctx.art, { ...opts, onlyLayers: new Set([item.layer.id]) });
    const data = g.getImageData(0, 0, 7, 7).data;
    if (data.some((value, index) => index % 4 === 3 && value > 12)) {
      hits.push(item);
      if (hits.length >= (options.limit ?? 13)) break;
    }
  }
  canvas.width = canvas.height = 0;
  return hits;
}
