import type { Psd } from 'ag-psd';
import { newPage, newLayer, newGroup, pagePixels, type Page, type Layer } from '../doc/model';
import { newPageArt, touchLayer, type PageArt } from '../draw/residency';
import { renderPage } from '../render/page';
import { makeCanvas } from './canvasops';
import { importGeometry, importKind, MAX_IMPORT_BYTES, MAX_SOURCE_PIXELS, type ImportInfo, type ImportOptions } from './importplan';
import { inspectPsd } from './psdimport';

export interface ImportRaster { name: string; path: string; left: number; top: number; visible: boolean; groupVisible: boolean; opacity: number }
export interface ImportSource {
  name: string;
  kind: 'pdf' | 'psd' | 'image';
  count: number;
  warnings: string[];
  layered: boolean;
  info(index: number): Promise<ImportInfo>;
  layerPixels: number;
  emit(index: number, layers: boolean, width: number, height: number, signal: AbortSignal,
    put: (canvas: HTMLCanvasElement, item: ImportRaster) => Promise<void>): Promise<void>;
  close(): Promise<void>;
}
export interface ImportedPage { page: Page; keys: Record<string, string> }
export function checkImportAbort(signal: AbortSignal): void { if (signal.aborted) throw new DOMException('Import cancelled', 'AbortError'); }
const nameOf = (name: string) => name.replace(/\.[^.]+$/, '').trim().slice(0, 100) || 'Imported artwork';
const flatItem = (name: string) => ({ name, path: 'Imported artwork', left: 0, top: 0, visible: true, groupVisible: true, opacity: 1 });

export async function openImportSource(file: File, password: string, signal: AbortSignal): Promise<ImportSource> {
  const kind = importKind(file.name);
  if (file.size > MAX_IMPORT_BYTES) throw new Error('Choose files smaller than 192 MiB each, or split this document into smaller files.');
  checkImportAbort(signal);
  if (kind === 'pdf') {
    const { openPdf, pdfBitmap } = await import('./pdfimport');
    const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()), password, signal);
    if (pdf.numPages > 5000) { await pdf.loadingTask.destroy(); throw new Error('Choose PDFs with up to 5000 pages; split larger documents first.'); }
    return { name: file.name, kind, count: pdf.numPages, warnings: ['PDF pages become rendered artwork. Original PDF text and vectors are not editable.'], layered: false, layerPixels: 0,
      async info(index) { checkImportAbort(signal); const p = await pdf.getPage(index + 1), v = p.getViewport({ scale: 1 }); return { width: v.width, height: v.height, vector: true, physical: { width: v.width / 72, height: v.height / 72 } }; },
      async emit(index, _layers, width, height, renderSignal, put) {
        const canvas = await pdfBitmap(pdf, index, width, height, renderSignal);
        try { await put(canvas, flatItem(`${nameOf(file.name)} · ${index + 1}`)); } finally { canvas.width = canvas.height = 0; }
      }, close: () => pdf.loadingTask.destroy() };
  }
  if (kind === 'image') {
    const bitmap = await createImageBitmap(file), width = bitmap.width, height = bitmap.height; bitmap.close();
    if (width * height > MAX_SOURCE_PIXELS) throw new Error('This image exceeds 64 megapixels. Reduce it before importing.');
    return { name: file.name, kind, count: 1, warnings: ['Images without physical-size metadata use the image DPI setting.'], layered: false, layerPixels: width * height,
      async info() { return { width, height }; },
      async emit(_index, _layers, targetW, targetH, renderSignal, put) {
        checkImportAbort(renderSignal); const image = await createImageBitmap(file), canvas = makeCanvas(targetW, targetH);
        try { const g = canvas.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, targetW, targetH); await put(canvas, flatItem(nameOf(file.name))); }
        finally { image.close(); canvas.width = canvas.height = 0; }
      }, async close() {} };
  }
  const ag = await import('ag-psd');
  const psd = ag.readPsd(await file.arrayBuffer(), { useRawData: true, skipThumbnail: true, skipLinkedFilesData: true, totalMemoryLimit: 256 * 1024 * 1024, imageResourcesWhitelist: ['resolutionInfo'] });
  checkImportAbort(signal);
  const analysis = inspectPsd(psd);
  const resolution = psd.imageResources?.resolutionInfo;
  const dpi = resolution ? resolution.horizontalResolution * (resolution.horizontalResolutionUnit === 'PPCM' ? 2.54 : 1) : undefined;
  const verticalDpi = resolution ? resolution.verticalResolution * (resolution.verticalResolutionUnit === 'PPCM' ? 2.54 : 1) : undefined;
  const physical = dpi && verticalDpi && dpi > 0 && verticalDpi > 0 ? { width: psd.width / dpi, height: psd.height / verticalDpi } : undefined;
  const warnings = [...analysis.warnings];
  if (!analysis.layered) warnings.push('This PSD will use its saved flattened composite. Save with Photoshop compatibility enabled if no composite is available.');
  else warnings.push('Supported pixel layers retain names, order, groups, visibility, opacity and placement. Text remains pixels.');
  return { name: file.name, kind, count: 1, warnings, layered: analysis.layered,
    layerPixels: analysis.leaves.reduce((sum, { source: l }) => sum + Math.max(0, (l.right ?? 0) - (l.left ?? 0)) * Math.max(0, (l.bottom ?? 0) - (l.top ?? 0)), 0),
    async info() { return { width: psd.width, height: psd.height, ...(physical ? { physical } : {}), ...(dpi ? { dpi } : {}) }; },
    async emit(_index, layers, width, height, renderSignal, put) {
      const write = async (source: HTMLCanvasElement, item: ImportRaster, sourceWidth: number, sourceHeight: number) => {
        const canvas = makeCanvas(Math.max(1, Math.round(source.width * width / sourceWidth)), Math.max(1, Math.round(source.height * height / sourceHeight)));
        try { const g = canvas.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, canvas.width, canvas.height); await put(canvas, item); }
        finally { canvas.width = canvas.height = 0; }
      };
      if (layers && analysis.layered) {
        for (const leaf of analysis.leaves) {
          checkImportAbort(renderSignal);
          const canvas = ag.getLayerCanvas(leaf.source);
          if (!canvas) throw new Error(`“${leaf.source.name ?? 'Layer'}” has no readable pixels. Try the flattened option or export PNG.`);
          try { await write(canvas, { name: leaf.source.name ?? 'Layer', path: leaf.path, left: (leaf.source.left ?? 0) * width / psd.width, top: (leaf.source.top ?? 0) * height / psd.height,
            visible: !leaf.source.hidden, groupVisible: leaf.groupVisible, opacity: leaf.source.opacity ?? 1 }, psd.width, psd.height); }
          finally { canvas.width = canvas.height = 0; }
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
      } else {
        checkImportAbort(renderSignal);
        const canvas = ag.getCompositeCanvas(psd);
        if (!canvas) throw new Error('This PSD has no saved flattened composite. Enable supported layers, or save with Photoshop compatibility / export PNG.');
        try { await write(canvas, flatItem(nameOf(file.name)), psd.width, psd.height); } finally { canvas.width = canvas.height = 0; }
      }
    }, async close() { analysis.leaves.length = 0; (psd as Partial<Psd>).children = []; delete psd.rawCompositeData; } };
}

/** Decode one page/layer at a time. A sink can encode pixels immediately instead of retaining them. */
export async function materializeImport(source: ImportSource, index: number, options: ImportOptions, signal: AbortSignal,
  sink?: (layer: Layer, canvas: HTMLCanvasElement) => Promise<void>) {
  checkImportAbort(signal);
  const info = await source.info(index), geometry = importGeometry(info, options);
  if (sink && geometry.reduced && !options.reduce) throw new Error(`“${source.name}” would render at ${geometry.requestedW} × ${geometry.requestedH} px. Enable Reduce oversized artwork or choose a lower resolution.`);
  const previewFactor = sink ? 1 : Math.min(1, 400 / geometry.rasterWidth, 600 / geometry.rasterHeight,
    Math.sqrt(8_000_000 / Math.max(1, source.layerPixels * (geometry.rasterWidth / info.width) ** 2)));
  const rasterWidth = Math.max(1, Math.floor(geometry.rasterWidth * previewFactor)), rasterHeight = Math.max(1, Math.floor(geometry.rasterHeight * previewFactor));
  const page = newPage(); page.title = `${nameOf(source.name)}${source.count > 1 ? ` · ${index + 1}` : ''}`.slice(0, 120);
  page.widthIn = geometry.width; page.heightIn = geometry.height; page.state.draw = 1;
  page.layout = { gutter: 0, border: 0, curve: 0, edgeBorder: false };
  page.groups = page.groups.filter((g) => g.kind === 'over');
  const size = pagePixels(page, options.dpi), art: PageArt = newPageArt(page.id, page.title, size.width, size.height);
  let groupKey = '', group = newGroup('background');
  try {
    await source.emit(index, options.layers, rasterWidth, rasterHeight, signal, async (canvas, item) => {
      checkImportAbort(signal);
      const key = item.path + ':' + item.groupVisible;
      if (key !== groupKey) { groupKey = key; group = newGroup('background'); group.name = item.path; group.visible = item.groupVisible; page.groups.push(group); }
      const layer = newLayer('colour'); layer.name = item.name.slice(0, 120); layer.visible = item.visible; layer.opacity = item.opacity;
      layer.image = { x: geometry.x + (item.left + canvas.width / 2) * geometry.artWidth / rasterWidth,
        y: geometry.y + (item.top + canvas.height / 2) * geometry.artHeight / rasterHeight,
        width: canvas.width * geometry.artWidth / rasterWidth, height: canvas.height * geometry.artHeight / rasterHeight,
        rotation: 0, pixelWidth: canvas.width, pixelHeight: canvas.height };
      group.layers.unshift(layer);
      if (sink) await sink(layer, canvas);
      else {
        const copy = makeCanvas(canvas.width, canvas.height); copy.getContext('2d')!.drawImage(canvas, 0, 0);
        art.planes[layer.id] = copy; art.planeSizes[layer.id] = { width: copy.width, height: copy.height }; touchLayer(art, layer.id);
      }
    });
    checkImportAbort(signal);
    if (!page.groups.some((g) => g.layers.length)) throw new Error('This page contains no readable artwork.');
    return { page, art, geometry, warnings: source.warnings };
  } catch (e) { releaseImportArt(art); throw e; }
}

export function releaseImportArt(art: PageArt): void { for (const c of Object.values(art.planes)) if (c) c.width = c.height = 0; }
export async function importPreview(source: ImportSource, index: number, options: ImportOptions, signal: AbortSignal) {
  const prepared = await materializeImport(source, index, options, signal);
  try {
    const scale = Math.min(400 / prepared.page.widthIn, 600 / prepared.page.heightIn);
    const canvas = makeCanvas(Math.max(1, Math.round(prepared.page.widthIn * scale)), Math.max(1, Math.round(prepared.page.heightIn * scale)));
    renderPage(canvas.getContext('2d')!, prepared.page, prepared.art, { scale });
    return { canvas, geometry: prepared.geometry };
  } finally { releaseImportArt(prepared.art); }
}
