import type { Pt } from '../doc/model';
import { constructionLines, measuringPoint, planeMap, type PerspectiveSetup } from '../geom/perspective';

export interface PerspectiveHandle { id: string; label: string; at: Pt }
export function perspectiveHandles(setup: PerspectiveSetup, width: number): PerspectiveHandle[] {
  const points: PerspectiveHandle[] = setup.ruler.vps.map((at, i) => ({ id: `vp${i}`, label: `VP ${i + 1}`, at }));
  const [a, b] = setup.ruler.vps;
  if (a) {
    // Keep the horizon grip apart from the usual central one-point vanishing point.
    const x = width * .15;
    const y = b && Math.abs(b.x - a.x) > 1e-8 ? a.y + (x - a.x) * (b.y - a.y) / (b.x - a.x) : a.y;
    points.push({ id: 'horizon', label: 'Horizon', at: { x, y } });
  }
  setup.plane?.forEach((at, i) => points.push({ id: `corner${i}`, label: `C${i + 1}`, at }));
  return points;
}

/** Every drag is evaluated against its starting snapshot, keeping cancellation and undo exact. */
export function movePerspectiveHandle(before: PerspectiveSetup, id: string, from: Pt, to: Pt): PerspectiveSetup {
  const after = structuredClone(before);
  if (id === 'horizon') {
    const dx = to.x - from.x, dy = to.y - from.y;
    after.ruler.vps.slice(0, 2).forEach((p) => { p.x += dx; p.y += dy; });
  } else if (id.startsWith('vp')) {
    const i = Number(id.slice(2));
    if (after.ruler.vps[i]) after.ruler.vps[i] = { ...to };
  } else if (id.startsWith('corner') && after.plane) {
    after.plane[Number(id.slice(6))] = { ...to };
    if (!planeMap(after.plane)) return structuredClone(before);
  }
  return after;
}

/** Shared overlay for both the real page and the live settings preview. */
export function drawPerspectiveGuides(g: CanvasRenderingContext2D, setup: PerspectiveSetup, width: number, height: number, scale: number, options: { handles?: boolean; opacity?: number; uiScale?: number } = {}): void {
  const unit = options.uiScale ?? 1;
  g.save(); g.globalAlpha = options.opacity ?? .55; g.lineWidth = unit; g.strokeStyle = '#277a96'; g.beginPath();
  for (const v of setup.ruler.vps) for (let i = 0; i <= 6; i++) {
    for (const p of [{ x: i / 6 * width, y: 0 }, { x: i / 6 * width, y: height }, { x: 0, y: i / 6 * height }, { x: width, y: i / 6 * height }]) {
      g.moveTo(v.x * scale, v.y * scale); g.lineTo((p.x + (p.x - v.x) * .02) * scale, (p.y + (p.y - v.y) * .02) * scale);
    }
  }
  g.stroke(); g.globalAlpha = Math.max(.5, options.opacity ?? .8); g.lineWidth = 1.5 * unit; g.beginPath();
  for (const line of constructionLines(setup)) line.forEach((p, i) => i ? g.lineTo(p.x * scale, p.y * scale) : g.moveTo(p.x * scale, p.y * scale));
  g.stroke();
  const [a, b] = setup.ruler.vps;
  if (a) {
    g.strokeStyle = '#b06c2e'; g.setLineDash([7 * unit, 5 * unit]); g.beginPath();
    if (b) { g.moveTo(a.x * scale, a.y * scale); g.lineTo(b.x * scale, b.y * scale); }
    else { g.moveTo(-width * scale, a.y * scale); g.lineTo(width * 2 * scale, a.y * scale); }
    g.stroke(); g.setLineDash([]);
  }
  if (setup.measure && setup.plane) {
    const p = measuringPoint(setup.plane);
    if (p) { g.fillStyle = '#277a96'; g.beginPath(); g.arc(p.x * scale, p.y * scale, 5 * unit, 0, 2 * Math.PI); g.fill(); }
  }
  if (options.handles) {
    g.globalAlpha = 1; g.font = `600 ${11 * unit}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of perspectiveHandles(setup, width)) {
      const x = p.at.x * scale, y = p.at.y * scale;
      g.fillStyle = p.id.startsWith('corner') ? '#96522c' : '#246e85'; g.strokeStyle = '#fff'; g.lineWidth = 2 * unit;
      g.beginPath(); g.arc(x, y, (p.id === 'horizon' ? 13 : 11) * unit, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.fillText(p.id === 'horizon' ? 'H' : p.id.startsWith('corner') ? p.label : String(Number(p.id.slice(2)) + 1), x, y);
      g.textAlign = 'left'; g.fillStyle = '#183c47'; g.fillText(p.label, x + 16 * unit, y - 15 * unit); g.textAlign = 'center';
    }
  }
  g.restore();
}
