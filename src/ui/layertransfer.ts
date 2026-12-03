import { findLayer, sheetOf } from '../doc/model';
import { groupLabel } from '../geom/groups';
import { applyLayerTransfer, planLayerTransfer, type LayerTransferBounds, type LayerTransferPlacement, type LayerTransferPlan } from '../geom/layertransfer';
import { isUnmoved, liftPixels, paintPixelTransform } from '../draw/pixeltransform';
import { touchLayer } from '../draw/residency';
import { makeCanvas } from '../io/canvasops';
import { renderPage } from '../render/page';
import { renderVectorLayer } from '../render/vector';
import type { DeskCtx } from './desk';
import { h, toast } from './dom';

/** Preview a transfer without changing the document; Apply commits pixels and ownership together. */
export function openLayerTransfer(ctx: DeskCtx, id: string, onMoved: () => void = () => {}): void {
  const { studio, page, art } = ctx;
  const item = findLayer(page, id);
  if (!item || studio.drawing) return;
  if (item.layer.locked || item.group.locked) { toast('Unlock the layer and its group before transferring.'); return; }
  const panels = ctx.panels();
  const groups = page.groups.filter(g => g.id !== item.group.id && g.kind !== 'gutter' && g.visible && !g.locked);
  if (!groups.length) { toast('There is no other unlocked, visible panel or page group.'); return; }
  const signature = () => JSON.stringify([page.groups, page.cuts, page.layout, page.widthIn, page.heightIn]);
  const original = signature(), revision = art.revs[id], source = art.planes[id];
  let rasterBounds: LayerTransferBounds | undefined;
  if (source?.width && !item.layer.image && !item.layer.vector && !item.layer.screenTone) {
    const data = source.getContext('2d')!.getImageData(0, 0, source.width, source.height).data;
    let x0 = source.width, y0 = source.height, x1 = -1, y1 = -1;
    for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) if (data[(y * source.width + x) * 4 + 3]) {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = y;
    }
    rasterBounds = x1 < 0 ? { x0: page.widthIn / 2, y0: page.heightIn / 2, x1: page.widthIn / 2, y1: page.heightIn / 2 }
      : { x0: x0 / ctx.book.dpi, y0: y0 / ctx.book.dpi, x1: (x1 + 1) / ctx.book.dpi, y1: (y1 + 1) / ctx.book.dpi };
  } else if (!source?.width && !art.parked && !art.saved[id]?.key && !item.layer.image && !item.layer.vector && !item.layer.screenTone
    && !item.layer.strokes.length && !item.layer.fills.length && !item.layer.pixelTransforms?.length) {
    // A newly created empty layer needs no resident canvas and must not become bitmap-only.
    rasterBounds = { x0: page.widthIn / 2, y0: page.heightIn / 2, x1: page.widthIn / 2, y1: page.heightIn / 2 };
  }
  const dest = h('select', { 'aria-label': 'Destination panel or group' }, groups.map(g => h('option', { value: g.id }, groupLabel(page, panels, g))));
  const initial = groups.find(g => g.kind === 'panel');
  if (initial) dest.value = initial.id;
  const placement = h('select', { 'aria-label': 'Transfer placement' }, h('option', { value: 'centre' }, 'Centre in destination'), h('option', { value: 'keep' }, 'Keep page position'));
  const preview = h('canvas', { 'aria-label': 'Layer transfer page preview', style: 'display:block;max-width:100%;max-height:45vh;object-fit:contain;margin:auto' });
  const status = h('p', { class: 'note', role: 'status' });
  const apply = h('button', { class: 'btn primary', type: 'submit' }, 'Move layer');
  const form = h('form', {}, h('header', {}, h('h2', {}, 'Move layer to panel')),
    h('div', { class: 'content' }, h('p', {}, item.layer.name), h('label', { class: 'field' }, 'Destination', dest),
      h('label', { class: 'field' }, 'Placement', placement), preview, status,
      h('p', { class: 'note' }, 'The layer keeps its identity and is placed on top in the destination. The destination’s clipping and opacity apply; Keep page position may hide artwork outside its panel. Over-frame stays as set.')),
    h('footer', {}, h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Cancel'), apply));
  const dialog = h('dialog', { 'aria-label': 'Move layer to panel' }, form);
  let plan: LayerTransferPlan | null = null, candidate: HTMLCanvasElement | null = null;
  const valid = () => !studio.drawing && ctx.stage.isConnected && studio.book === ctx.book && ctx.book.pages.includes(page)
    && signature() === original && art.revs[id] === revision && art.planes[id] === source;
  function draw(): void {
    candidate = null; plan = null; apply.disabled = true;
    const result = planLayerTransfer(page, panels, id, dest.value, placement.value as LayerTransferPlacement, rasterBounds);
    if (result.error) { status.textContent = result.error; preview.width = preview.height = 0; return; }
    plan = result.plan!;
    if (plan.pixels) {
      if (!source?.width) { status.textContent = 'This layer’s pixels are not loaded yet.'; return; }
      candidate = makeCanvas(source.width, source.height);
      candidate.getContext('2d')!.drawImage(source, 0, 0);
      const lifted = liftPixels(source, [{ x: 0, y: 0 }, { x: page.widthIn, y: 0 }, { x: page.widthIn, y: page.heightIn }, { x: 0, y: page.heightIn }], ctx.book.dpi);
      if (lifted) paintPixelTransform(candidate.getContext('2d')!, lifted, plan.matrix, ctx.book.dpi);
    } else if (item!.layer.vector && !isUnmoved(plan.matrix)) {
      candidate = makeCanvas(art.width, art.height);
      renderVectorLayer(plan.layer, candidate, ctx.book.dpi);
    }
    const draft = structuredClone(page);
    applyLayerTransfer(draft, plan);
    preview.width = 420; preview.height = Math.round(420 * page.heightIn / page.widthIn);
    renderPage(preview.getContext('2d')!, draft, candidate ? { ...art, planes: { ...art.planes, [id]: candidate } } : art,
      { scale: 420 / page.widthIn, panels, sheet: sheetOf(ctx.book) });
    status.textContent = 'Review the destination panel before moving. Cancel leaves the original unchanged.';
    apply.disabled = false;
  }
  dest.addEventListener('change', draw); placement.addEventListener('change', draw);
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!plan || apply.disabled) return;
    if (!valid()) { apply.disabled = true; status.textContent = 'The page changed. Cancel and reopen Move layer to panel.'; return; }
    const before = structuredClone(page.groups), draft = structuredClone(page);
    applyLayerTransfer(draft, plan);
    const after = structuredClone(draft.groups), nextPixels = candidate;
    const oldPixels = nextPixels && source?.width ? makeCanvas(source.width, source.height) : null;
    if (oldPixels) oldPixels.getContext('2d')!.drawImage(source!, 0, 0);
    const live = source ?? (nextPixels ? makeCanvas(nextPixels.width, nextPixels.height) : null);
    const write = (groups: typeof page.groups, pixels: HTMLCanvasElement | null) => {
      page.groups = structuredClone(groups); page.updatedAt = Date.now();
      if (live && pixels) {
        live.width = pixels.width; live.height = pixels.height; live.getContext('2d')!.drawImage(pixels, 0, 0);
        art.planes[id] = live; art.planeSizes[id] = { width: live.width, height: live.height }; touchLayer(art, id);
      } else if (live && !source && !pixels) { delete art.planes[id]; delete art.planeSizes[id]; touchLayer(art, id); }
    };
    if (nextPixels) studio.pinDrawn(art);
    studio.run({ label: 'Move layer to panel', drawings: [{ id: page.id }], do: () => write(after, nextPixels), undo: () => write(before, oldPixels) });
    dialog.close(); onMoved(); ctx.chrome(); ctx.request();
  });
  dialog.addEventListener('close', () => dialog.remove());
  draw(); document.body.append(dialog); dialog.showModal();
}
