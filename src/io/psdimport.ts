import type { Layer as PsdLayer, Psd } from 'ag-psd';
import { MAX_SOURCE_PIXELS } from './importplan';

export interface PsdLeaf { source: PsdLayer; path: string; groupVisible: boolean }
/** Conservative support: complex compositing uses the saved composite instead of guessing. */
export function inspectPsd(psd: Psd): { leaves: PsdLeaf[]; warnings: string[]; layered: boolean } {
  const warnings = new Set<string>(), leaves: PsdLeaf[] = [];
  let layered = true;
  const unsupported = (message: string) => { layered = false; warnings.add(message); };
  if (psd.width * psd.height > MAX_SOURCE_PIXELS) throw new Error('This PSD exceeds 64 megapixels. Export a smaller PSD or PNG before importing.');
  let nodes = 0;
  const walk = (list: PsdLayer[], path: string, visible: boolean, depth: number): void => {
    if (depth > 20) throw new Error('This PSD has too many nested folders. Simplify its folders before importing.');
    for (const layer of list) {
      if (++nodes > 500) throw new Error('Import PSDs with up to 500 layers and folders. Split this file into smaller documents.');
      if (layer.mask || layer.realMask || layer.vectorMask || layer.clipping) unsupported('Masks and clipping require the saved flattened composite.');
      if (layer.effects || layer.adjustment || layer.vectorFill || layer.vectorStroke || layer.filterMask) unsupported('Effects, adjustments or vector shapes require the saved flattened composite.');
      if (layer.blendMode && layer.blendMode !== 'normal' && !(layer.children && layer.blendMode === 'pass through')) unsupported('This document uses blend modes that need the saved flattened composite.');
      if (layer.children) {
        if ((layer.opacity ?? 1) !== 1) unsupported('Folder opacity requires the saved flattened composite.');
        if (path) warnings.add('Nested folders become named groups; folder hierarchy is not retained.');
        walk(layer.children, [path, layer.name ?? 'Group'].filter(Boolean).join(' / '), visible && !layer.hidden, depth + 1);
      } else {
        const width = Math.max(0, (layer.right ?? 0) - (layer.left ?? 0)), height = Math.max(0, (layer.bottom ?? 0) - (layer.top ?? 0));
        if (width * height > MAX_SOURCE_PIXELS) throw new Error('A PSD layer exceeds 64 megapixels. Reduce it before importing.');
        if (layer.text || layer.placedLayer) warnings.add('Text and smart objects import as their saved pixels, without editable text or smart-object data.');
        if (width && height && (layer.rawData || layer.canvas || layer.imageData)) leaves.push({ source: layer, path: path || 'Imported artwork', groupVisible: visible });
        else if (layer.text || layer.placedLayer) unsupported('A text or smart-object layer has no saved pixels.');
      }
    }
  };
  walk(psd.children ?? [], '', true, 0);
  if (!leaves.length) layered = false;
  if (psd.colorMode === 4) warnings.add('CMYK is converted to working RGB; this is not a color-managed print proof.');
  if ((psd.bitsPerChannel ?? 8) > 8) warnings.add('Higher-bit-depth pixels are converted to 8-bit working artwork.');
  return { leaves, warnings: [...warnings], layered };
}
