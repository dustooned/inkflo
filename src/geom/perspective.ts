import type { Pt } from '../doc/model';
import type { Ruler } from '../draw/assist';

/** Control points only. Plane corners are near-left, near-right, far-right, far-left. */
export interface PerspectiveSetup {
  ruler: Ruler;
  plane?: [Pt, Pt, Pt, Pt];
  divisions?: number;
  circle?: boolean;
  measure?: boolean;
  figure?: { from: Pt; to: Pt; height: number };
}
export interface PerspectivePreset { id: string; name: string; setup: PerspectiveSetup }

export function scaleSetup(setup: PerspectiveSetup, x: number, y: number): PerspectiveSetup {
  const point = (p: Pt): Pt => ({ x: p.x * x, y: p.y * y });
  return { ...structuredClone(setup), ruler: { ...structuredClone(setup.ruler), center: point(setup.ruler.center), vps: setup.ruler.vps.map(point) },
    ...(setup.figure ? { figure: { ...structuredClone(setup.figure), height: setup.figure.height * y } } : {}),
    ...(setup.plane ? { plane: setup.plane.map(point) as [Pt, Pt, Pt, Pt] } : {}) };
}

/** Homography from a unit square to a convex quadrilateral. Invalid planes stay invalid. */
export function planeMap(q: readonly Pt[]): ((p: Pt) => Pt | null) | null {
  if (q.length !== 4 || q.some((p) => !Number.isFinite(p.x + p.y))) return null;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!, b = q[(i + 1) % 4]!, c = q[(i + 2) % 4]!;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9 || (sign && Math.sign(cross) !== sign)) return null;
    sign = Math.sign(cross);
  }
  const [a, b, c, d] = q as [Pt, Pt, Pt, Pt];
  const dx = a.x - b.x + c.x - d.x, dy = a.y - b.y + c.y - d.y;
  const ux = b.x - c.x, uy = b.y - c.y, vx = d.x - c.x, vy = d.y - c.y;
  const det = ux * vy - vx * uy;
  const g = Math.abs(dx) + Math.abs(dy) < 1e-10 ? 0 : (dx * vy - vx * dy) / det;
  const h = Math.abs(dx) + Math.abs(dy) < 1e-10 ? 0 : (ux * dy - dx * uy) / det;
  const den = [1, 1 + g, 1 + h, 1 + g + h];
  if (![g, h].every(Number.isFinite) || den.some((v) => v < 1e-8)) return null;
  return (p) => {
    const w = g * p.x + h * p.y + 1;
    if (Math.abs(w) < 1e-8) return null;
    const x = ((b.x - a.x + g * b.x) * p.x + (d.x - a.x + h * d.x) * p.y + a.x) / w;
    const y = ((b.y - a.y + g * b.y) * p.x + (d.y - a.y + h * d.y) * p.y + a.y) / w;
    return Number.isFinite(x + y) ? { x, y } : null;
  };
}

/** Ground-plane height transfer for verticals parallel to the image (one/two-point). */
export function transferHeight(q: readonly Pt[], from: Pt, to: Pt, height: number): [Pt, Pt] | null {
  const map = planeMap(q), base = map?.(from), target = map?.(to);
  if (!map || !base || !target || height <= 0) return null;
  const [a, b, c, d] = q as [Pt, Pt, Pt, Pt];
  // Horizon through the two plane-direction vanishing points, in homogeneous coordinates.
  const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const hp = (p: Pt) => [p.x, p.y, 1];
  const line = (p: Pt, r: Pt) => cross(hp(p), hp(r));
  const horizon = cross(cross(line(a, b), line(d, c)), cross(line(a, d), line(b, c)));
  const length = Math.hypot(...horizon);
  if (length < 1e-12) return null;
  const at = (p: Pt) => horizon[0]! * p.x + horizon[1]! * p.y + horizon[2]!;
  const ref = at(base), dest = at(target);
  if (Math.abs(ref) < 1e-10 || dest / ref <= 0) return null;
  return [target, { x: target.x, y: target.y - height * dest / ref }];
}

/** Vanishing point of equal X/Y diagonals on the calibrated plane; null means at infinity. */
export function measuringPoint(q: readonly Pt[]): Pt | null {
  const map = planeMap(q);
  if (!map) return null;
  const a = map({ x: 0, y: 0 })!, b = map({ x: 1, y: 1 })!, c = map({ x: 0, y: .5 })!, d = map({ x: .5, y: 1 })!;
  const ux = b.x - a.x, uy = b.y - a.y, vx = d.x - c.x, vy = d.y - c.y;
  const den = ux * vy - uy * vx;
  if (Math.abs(den) < 1e-10) return null;
  const t = ((c.x - a.x) * vy - (c.y - a.y) * vx) / den;
  const p = { x: a.x + ux * t, y: a.y + uy * t };
  return Number.isFinite(p.x + p.y) ? p : null;
}

/** Derived guides only; never stored as strokes. */
export function constructionLines(setup: PerspectiveSetup): Pt[][] {
  if (!setup.plane) return [];
  const map = planeMap(setup.plane);
  if (!map) return [];
  const lines: Pt[][] = [];
  const n = Math.max(1, Math.min(32, Math.round(setup.divisions ?? 6)));
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    for (const ends of [[{ x: u, y: 0 }, { x: u, y: 1 }], [{ x: 0, y: u }, { x: 1, y: u }]]) {
      const points = ends.map(map);
      if (points.every((p) => p !== null)) lines.push(points as Pt[]);
    }
  }
  if (setup.circle) {
    const points = Array.from({ length: 97 }, (_, i) => map({ x: 0.5 + 0.5 * Math.cos(i / 96 * 2 * Math.PI), y: 0.5 + 0.5 * Math.sin(i / 96 * 2 * Math.PI) }));
    if (points.every((p) => p !== null)) lines.push(points as Pt[]);
  }
  if (setup.measure) {
    lines.push([setup.plane[0], setup.plane[2]], [setup.plane[1], setup.plane[3]]);
    const at = measuringPoint(setup.plane);
    if (at) lines.push([setup.plane[0], at]);
  }
  if (setup.figure && setup.ruler.vps.length < 3) {
    const { from, to, height } = setup.figure;
    const origin = map(from), stick = transferHeight(setup.plane, from, to, height);
    if (origin) lines.push([origin, { x: origin.x, y: origin.y - height }]);
    if (stick) lines.push(stick);
  }
  return lines;
}
