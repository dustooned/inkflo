import { describe, expect, it } from 'vitest';
import { DEFAULT_RULER } from '../draw/assist';
import type { PerspectiveSetup } from '../geom/perspective';
import { movePerspectiveHandle, perspectiveHandles } from './perspectiveguides';

const setup = (): PerspectiveSetup => ({ ruler: { ...structuredClone(DEFAULT_RULER), kind: 'perspective', vps: [{ x: -2, y: 4 }, { x: 9, y: 4 }, { x: 3, y: -20 }], vertical: false }, plane: [{ x: 1, y: 9 }, { x: 5, y: 9 }, { x: 4, y: 5 }, { x: 2, y: 5 }] });
describe('direct perspective adjustment', () => {
  it('moves the horizon as a pair without moving the third vanishing point', () => {
    const before = setup();
    const after = movePerspectiveHandle(before, 'horizon', { x: 1, y: 4 }, { x: 2, y: 5 });
    expect(after.ruler.vps).toEqual([{ x: -1, y: 5 }, { x: 10, y: 5 }, { x: 3, y: -20 }]);
    expect(before.ruler.vps[0]).toEqual({ x: -2, y: 4 });
  });
  it('moves an individual vanishing point while keeping the other families unchanged', () => {
    const before = setup(), after = movePerspectiveHandle(before, 'vp2', { x: 3, y: -20 }, { x: 4, y: -15 });
    expect(after.ruler.vps[2]).toEqual({ x: 4, y: -15 });
    expect(after.ruler.vps.slice(0, 2)).toEqual(before.ruler.vps.slice(0, 2));
  });
  it('keeps the previous valid plane when a dragged corner would cross it', () => {
    const before = setup();
    expect(movePerspectiveHandle(before, 'corner0', { x: 1, y: 9 }, { x: 6, y: 3 })).toEqual(before);
    expect(movePerspectiveHandle(before, 'corner0', { x: 1, y: 9 }, { x: .5, y: 8 }).plane![0]).toEqual({ x: .5, y: 8 });
  });
  it('provides a visible horizon grip separately from a central one-point VP', () => {
    const s = setup(); s.ruler.vps = [{ x: 3, y: 4 }];
    const handles = perspectiveHandles(s, 6);
    expect(handles.find((h) => h.id === 'horizon')!.at.x).toBeCloseTo(.9);
    expect(handles.filter((h) => h.id.startsWith('corner'))).toHaveLength(4);
  });
});
