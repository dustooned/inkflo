import { clipBaseOf, findLayer, type Layer, type Page, type Pt } from '../doc/model';
import { applyPoint, invert, type Mat } from '../engine/core/selxform';
import { composeMatrix, IDENTITY_MATRIX, isUnmoved } from '../draw/pixeltransform';
import type { Panel } from './carve';
import { panelForGroup } from './groups';

export type LayerTransferPlacement = 'keep' | 'centre';
export interface LayerTransferBounds { x0: number; y0: number; x1: number; y1: number }
export interface LayerTransferPlan {
  layerId: string;
  sourceGroupId: string;
  targetGroupId: string;
  layer: Layer;
  matrix: Mat;
  /** Rebase the resident bitmap and record this same operation for rebuild. */
  pixels: boolean;
}
export type LayerTransferResult = { plan: LayerTransferPlan; error?: never } | { error: string; plan?: never };

const point = (m: Mat, p: Pt): Pt => { const [x, y] = applyPoint(m, p.x, p.y); return { x, y }; };
const middle = (b: LayerTransferBounds): Pt => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });
const corners = (b: LayerTransferBounds): Pt[] => [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }];
const translation = (m: Mat) => Math.abs(m[0] - 1) < 1e-8 && Math.abs(m[1]) < 1e-8 && Math.abs(m[2]) < 1e-8 && Math.abs(m[3] - 1) < 1e-8;

/** A transfer keeps the layer id. Destination masking and group opacity deliberately apply. */
export function planLayerTransfer(page: Page, panels: Panel[], layerId: string, targetGroupId: string,
  placement: LayerTransferPlacement = 'centre', rasterBounds?: LayerTransferBounds): LayerTransferResult {
  const item = findLayer(page, layerId), target = page.groups.find(g => g.id === targetGroupId);
  if (!item || !target) return { error: 'That layer or destination is no longer available.' };
  const { layer, group } = item;
  if (group === target) return { error: 'Choose a different panel or page group.' };
  if (layer.locked || group.locked || target.locked) return { error: 'Unlock the layer, its group and the destination before transferring.' };
  if (!target.visible) return { error: 'Show the destination group before transferring.' };
  if (target.kind === 'gutter') return { error: 'Choose a panel, Background or Over panels as the destination.' };
  const feedsToneMask = layer.type === 'colour' && !layer.screenTone
    && [...group.layers, ...target.layers].some(l => l.id !== layerId && l.screenTone && l.clipToFill);
  if (layer.clipBelow || layer.clipToFill || feedsToneMask || group.layers.some((l, i) => l.clipBelow && clipBaseOf(group.layers, i)?.id === layerId)) {
    return { error: 'This layer participates in clipping. Unclip it and its dependent layers before transferring.' };
  }
  if (layer.fills.length) return { error: 'This layer contains replayable fills tied to panel reference lines. Transfer a placed artwork copy instead, or keep it in its original panel.' };
  const remaining = page.groups.flatMap(g => g.layers.filter(l => l.id !== layerId).map(l => ({ group: g, layer: l })));
  // All-visible fills read lines page-wide. Background reference lines also feed every panel.
  // Images and procedural screentones are explicitly excluded by refAlpha/layerKit.
  const contributesWalls = !layer.image && !layer.screenTone;
  const globalReference = group.kind === 'background' || target.kind === 'background';
  const affectsFills = contributesWalls && remaining.some(owner => owner.layer.fills.some(fill => fill.refer === 'all'
    || layer.fillRef && (globalReference || owner.group.id === group.id || owner.group.id === target.id)));
  if (affectsFills) {
    return { error: 'Other fills use this group’s reference lines. Transfer a placed artwork copy to keep their rebuild unchanged.' };
  }
  const sourcePanel = panelForGroup(panels, group), targetPanel = panelForGroup(panels, target);
  if (target.kind === 'panel' && !targetPanel) return { error: 'That panel is no longer on the page.' };
  const sourceMatrix = sourcePanel?.transform?.matrix ?? IDENTITY_MATRIX;
  const targetMatrix = targetPanel?.transform?.matrix ?? IDENTITY_MATRIX;
  const targetInverse = invert(targetMatrix);
  if (!targetInverse) return { error: 'That panel transform cannot be inverted.' };
  let centre: Pt;
  if (layer.image) centre = { x: layer.image.x, y: layer.image.y };
  else if (layer.vector && layer.strokes.length) {
    const bounds = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const stroke of layer.strokes) for (const p of stroke.pts) {
      bounds.x0 = Math.min(bounds.x0, p.x); bounds.y0 = Math.min(bounds.y0, p.y);
      bounds.x1 = Math.max(bounds.x1, p.x); bounds.y1 = Math.max(bounds.y1, p.y);
    }
    centre = middle(bounds);
  } else centre = rasterBounds ? middle(rasterBounds) : (sourcePanel?.source ?? sourcePanel)?.centroid ?? { x: page.widthIn / 2, y: page.heightIn / 2 };
  const from = point(sourceMatrix, centre), to = targetPanel?.centroid ?? { x: page.widthIn / 2, y: page.heightIn / 2 };
  const offset: Mat = [1, 0, 0, 1, placement === 'centre' ? to.x - from.x : 0, placement === 'centre' ? to.y - from.y : 0];
  const matrix = composeMatrix(targetInverse, composeMatrix(offset, sourceMatrix));
  const next = structuredClone(layer);
  let pixels = false;
  // A truly empty layer has no artwork to position. In particular, do not add a 0/0 pixel
  // operation: replay reserves that first-operation marker for imported bitmap-only artwork.
  const emptyRaster = !layer.image && !layer.vector && !layer.screenTone && !layer.strokes.length && !layer.pixelTransforms?.length
    && rasterBounds && rasterBounds.x0 === rasterBounds.x1 && rasterBounds.y0 === rasterBounds.y1;
  if (!isUnmoved(matrix) && !emptyRaster) {
    if (layer.screenTone || layer.asTone) return { error: 'Editable tone patterns cannot be rebased without changing their pattern phase. Keep page position between untransformed panels, or transfer a placed artwork copy.' };
    const scale = Math.hypot(matrix[0], matrix[1]);
    const determinant = matrix[0] * matrix[3] - matrix[1] * matrix[2];
    const similarity = scale > 1e-8 && determinant > 0 && Math.abs(matrix[0] * matrix[2] + matrix[1] * matrix[3]) < 1e-8
      && Math.abs(scale - Math.hypot(matrix[2], matrix[3])) < 1e-8;
    if (layer.image) {
      if (!similarity) return { error: 'This panel transform would shear or reflect the image. Keep it in its original group or transfer to an untransformed panel.' };
      const image = next.image!;
      Object.assign(image, point(matrix, image), { width: image.width * scale, height: image.height * scale,
        rotation: image.rotation + Math.atan2(matrix[1], matrix[0]) * 180 / Math.PI });
      if (image.edge) image.edge.width *= scale;
    } else if (layer.vector) {
      if (!similarity || layer.strokes.some(s => s.styledVector) || layer.pixelTransforms?.length) return { error: 'This vector appearance cannot be rebased without changing its brush rendering. Keep page position between untransformed panels, or transfer a placed artwork copy.' };
      next.strokes = next.strokes.map(s => ({ ...s, pts: s.pts.map(p => point(matrix, p)), w: s.w * scale }));
    } else {
      if (!rasterBounds) return { error: 'This layer’s pixels are not loaded yet. Try again in a moment.' };
      if (!translation(matrix)) return { error: 'Painted layers can move between panels with matching rotation and scale. Use a placed artwork copy for differently transformed panels.' };
      if (corners(rasterBounds).map(p => point(matrix, p)).some(p => p.x < -1e-8 || p.y < -1e-8 || p.x > page.widthIn + 1e-8 || p.y > page.heightIn + 1e-8)) {
        return { error: 'This move would cut pixels off the page. Keep page position or choose a larger destination.' };
      }
      pixels = true;
      next.pixelTransforms = [...next.pixelTransforms ?? [], { polygon: corners({ x0: 0, y0: 0, x1: page.widthIn, y1: page.heightIn }),
        matrix: [...matrix], strokes: layer.strokes.length, fills: 0 }];
    }
    if (next.outline && similarity) next.outline.width *= scale;
  }
  return { plan: { layerId, sourceGroupId: group.id, targetGroupId, layer: next, matrix, pixels } };
}

/** Apply a validated plan to a draft or a Studio command's page. The new layer sits on top. */
export function applyLayerTransfer(page: Page, plan: LayerTransferPlan): void {
  const source = page.groups.find(g => g.id === plan.sourceGroupId), target = page.groups.find(g => g.id === plan.targetGroupId);
  if (!source || !target || !source.layers.some(l => l.id === plan.layerId)) throw new Error('The layer transfer target changed.');
  source.layers = source.layers.filter(l => l.id !== plan.layerId);
  target.layers.unshift(structuredClone(plan.layer));
}
