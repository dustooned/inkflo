/**
 * Lock transparent pixels for fills: wherever the layer was fully transparent before, the result
 * keeps it that way. `before` and `after` are the same box of RGBA pixels. Pure.
 */
export function keepTransparent(before: ImageData, after: ImageData): void {
  const b = before.data, a = after.data;
  for (let i = 3; i < b.length; i += 4) {
    if (b[i]) continue;
    a[i - 3] = b[i - 3]!;
    a[i - 2] = b[i - 2]!;
    a[i - 1] = b[i - 1]!;
    a[i] = 0;
  }
}
