import type { Letter, Page } from '../doc/model';
import { panelAt, type Panel } from './carve';
import { centreIn, sourceIndex } from './lettering';
import { balloonGroup, firstBalloon } from './captiongroup';

export type ValueMode = 'original' | 'gray' | 'two' | 'three';

/** Work on preview pixels only; retain alpha so paper is not mistaken for a silhouette. */
export function reviewValues(pixels: Uint8ClampedArray, mode: ValueMode, threshold = 128): void {
  if (mode === 'original') return;
  const t = Math.max(1, Math.min(254, threshold));
  for (let i = 0; i < pixels.length; i += 4) {
    const y = .2126 * pixels[i]! + .7152 * pixels[i + 1]! + .0722 * pixels[i + 2]!;
    const v = mode === 'gray' ? y : mode === 'two' ? (y < t ? 0 : 255) : y < t * .5 ? 0 : y < t + (255 - t) * .5 ? 128 : 255;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = v;
  }
}

/** Script-linked balloons first in script order; unlinked balloons follow geometric order. */
export function readingTrack(page: Page, panels: Panel[], rtl = false): Letter[] {
  const beats = new Map(page.beats.map((b, i) => [b.id, i]));
  const key = (l: Letter): number[] => {
    const root = firstBalloon(page.balloons, l);
    const bi = root.src ? beats.get(root.src.beat) : undefined;
    if (bi !== undefined) return [0, bi, sourceIndex(page.beats[bi]!, root.src!), balloonGroup(page.balloons, root).indexOf(l)];
    const c = centreIn(l);
    return [1, panelAt(panels, c)?.index ?? 999, Math.round(c.y / .35), c.x * (rtl ? -1 : 1)];
  };
  return [...page.balloons].sort((a, b) => {
    const x = key(a), y = key(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
    return 0;
  });
}
