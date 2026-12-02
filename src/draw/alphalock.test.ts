import { describe, expect, it } from 'vitest';
import { clipBaseOf, newLayer, type Layer, type Stroke } from '../doc/model';
import { keepTransparent } from './alphalock';
import { toRecord } from './replay';

const px = (rgba: number[]) => ({ data: new Uint8ClampedArray(rgba), width: rgba.length / 4, height: 1 }) as unknown as ImageData;

describe('lock transparent pixels', () => {
  it('keeps empty pixels empty and lets painted pixels change', () => {
    const before = px([0, 0, 0, 0, 10, 20, 30, 255, 5, 5, 5, 128]);
    const after = px([200, 0, 0, 255, 200, 0, 0, 255, 200, 0, 0, 255]);
    keepTransparent(before, after);
    expect([...after.data]).toEqual([0, 0, 0, 0, 200, 0, 0, 255, 200, 0, 0, 255]);
  });

  it('marks a replayed stroke so a rebuild matches what was drawn', () => {
    const stroke: Stroke = { pts: [{ x: 1, y: 1 }, { x: 2, y: 1 }], w: 0.02, brushId: 'x', seed: 1 };
    expect(toRecord(stroke, 'ink', 300).lockAlpha).toBeUndefined();
    expect(toRecord({ ...stroke, lock: true }, 'ink', 300).lockAlpha).toBe(true);
    // an eraser is never locked: it still erases
    expect(toRecord({ ...stroke, lock: true, erase: true }, 'ink', 300).lockAlpha).toBeUndefined();
  });
});

describe('clip to layer below', () => {
  const stack = (clips: boolean[]): Layer[] => clips.map((c, i) => ({ ...newLayer('colour', `l${i}`), ...(c ? { clipBelow: true as const } : {}) }));

  it('finds the nearest layer below that is not itself clipped', () => {
    const layers = stack([true, true, false, false]); // top first
    expect(clipBaseOf(layers, 0)?.id).toBe('l2');
    expect(clipBaseOf(layers, 1)?.id).toBe('l2');
    expect(clipBaseOf(layers, 2)?.id).toBe('l3');
  });

  it('has no base at the bottom, or when everything below is clipped', () => {
    expect(clipBaseOf(stack([true]), 0)).toBeNull();
    expect(clipBaseOf(stack([false, true, true]), 0)?.id).toBeUndefined();
    expect(clipBaseOf(stack([false, true, true]), 1)).toBeNull();
  });
});
