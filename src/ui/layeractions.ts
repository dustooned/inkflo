import { findLayer, newId } from '../doc/model';
import { touchLayer } from '../draw/residency';
import { makeCanvas } from '../io/canvasops';
import type { DeskCtx } from './desk';
import { toast } from './dom';

export function duplicateLayer(ctx: DeskCtx, id: string): string | null {
  const found = findLayer(ctx.page, id);
  if (!found || found.layer.locked || found.group.locked || ctx.studio.drawing) return null;
  const source = ctx.art.planes[id];
  if (found.layer.image && !source?.width) { toast('Wait for this image to load before duplicating it.'); return null; }
  const copy = structuredClone(found.layer);
  copy.id = newId('ly'); copy.name += ' copy';
  if (source?.width) {
    const canvas = makeCanvas(source.width, source.height);
    canvas.getContext('2d')!.drawImage(source, 0, 0);
    ctx.art.planes[copy.id] = canvas;
    ctx.art.planeSizes[copy.id] = { width: canvas.width, height: canvas.height };
    touchLayer(ctx.art, copy.id);
  }
  ctx.studio.pinDrawn(ctx.art);
  ctx.studio.editPage(ctx.page, 'Duplicate layer', ['groups'], p => {
    const item = findLayer(p, id);
    if (item) item.group.layers.splice(item.group.layers.indexOf(item.layer) + 1, 0, copy);
  });
  return copy.id;
}
