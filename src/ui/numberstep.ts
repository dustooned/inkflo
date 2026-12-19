/** Nudge the current value without snapping manually entered precision onto a different grid. */
export function incrementNumber(value: number, direction: number, step: number, min = -Infinity, max = Infinity): number {
  const start = Number.isFinite(value) ? value : Number.isFinite(min) ? min : 0;
  if (!Number.isFinite(step) || step <= 0) return Math.max(min, Math.min(max, start));
  const next = Number((start + direction * step).toPrecision(12));
  return Math.max(min, Math.min(max, next));
}
