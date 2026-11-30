/**
 * Draws a 2Dope import plan (`io/from2dope.ts`) into canvases, in the browser.
 */
import { readZip } from '../engine/io/zip';
import { assetKey } from './capture';
import { encodePng, makeCanvas } from './canvasops';
import { planAssets, planImport, readDopeJson, type ImportPlan } from './from2dope';
import type { BookAsset } from '../doc/model';

export const DOPE_ACCEPT = '.2dope';
export const isDopeFile = (f: { name: string }) => /\.2dope$/i.test(f.name);

export interface DopeFrames {
  plan: ImportPlan;
  frames: { label: string; canvas: HTMLCanvasElement }[];
}

/** Read a `.2dope` file and draw its frames (transparent unless the shot has a background). */
export async function readDopeFrames(bytes: Uint8Array, name = '2Dope'): Promise<DopeFrames> {
  if (bytes.length > 1024 * 1024 * 1024) throw new Error('This 2Dope file is too large.');
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('This is not a .2dope file.');
  const zip = await readZip(bytes);
  const json = zip.get('project.json');
  if (!json) throw new Error('This file has no 2Dope project in it.');
  const file = readDopeJson(new TextDecoder().decode(json));
  const plan = planImport(file, file.name || name);
  const images = new Map<string, ImageBitmap>();
  const missing: string[] = [];
  try {
    for (const path of planAssets(plan)) {
      const data = zip.get(path);
      if (!data) { missing.push(path); continue; }
      images.set(path, await createImageBitmap(new Blob([data as BlobPart], { type: 'image/png' })));
    }
    if (missing.length) plan.notes.push(`${missing.length} picture${missing.length === 1 ? ' is' : 's are'} missing from this file and came in blank.`);
    const scratch = makeCanvas(plan.width, plan.height);
    const frames = plan.frames.map((f) => {
      const c = makeCanvas(plan.width, plan.height);
      const g = c.getContext('2d')!;
      if (plan.background) { g.fillStyle = plan.background; g.fillRect(0, 0, c.width, c.height); }
      const s = scratch.getContext('2d')!;
      for (const op of f.ops) {
        s.setTransform(1, 0, 0, 1, 0, 0);
        s.clearRect(0, 0, scratch.width, scratch.height);
        s.setTransform(...op.matrix);
        for (const p of op.planes) { const img = images.get(p); if (img) s.drawImage(img, 0, 0); }
        g.globalAlpha = op.alpha;
        g.drawImage(scratch, 0, 0);
        g.globalAlpha = 1;
      }
      return { label: f.label, canvas: c };
    });
    scratch.width = scratch.height = 0;
    return { plan, frames };
  } finally {
    for (const b of images.values()) b.close();
  }
}

/** A `.2dope` file as book images: one per frame, named after the shot and frame. */
export async function prepareDopeAssets(file: File): Promise<{ items: { asset: BookAsset; bytes: Uint8Array }[]; notes: string[]; name: string }> {
  const base = file.name.replace(/\.2dope$/i, '').trim() || '2Dope';
  const { plan, frames } = await readDopeFrames(new Uint8Array(await file.arrayBuffer()), base);
  const items: { asset: BookAsset; bytes: Uint8Array }[] = [];
  for (const f of frames) {
    const bytes = await encodePng(f.canvas);
    const label = frames.length > 1 ? `${plan.name} · ${f.label}` : plan.name;
    items.push({ asset: { key: assetKey(bytes), name: label.slice(0, 120), width: f.canvas.width, height: f.canvas.height }, bytes });
    f.canvas.width = f.canvas.height = 0;
  }
  return { items, notes: plan.notes, name: plan.name };
}
