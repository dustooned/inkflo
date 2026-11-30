import { describe, expect, it } from 'vitest';
import { constructionLines, measuringPoint, planeMap, scaleSetup, transferHeight, type PerspectiveSetup } from './perspective';
import { DEFAULT_RULER, AssistLock } from '../draw/assist';
import type { Pt } from '../doc/model';

const plane: [Pt, Pt, Pt, Pt] = [{ x: 0, y: 4 }, { x: 4, y: 4 }, { x: 3, y: 2 }, { x: 1, y: 2 }];
describe('perspective construction', () => {
  it('projects equal plane divisions non-uniformly in screen space', () => {
    const map = planeMap(plane)!;
    // Independent fixture: x=(4u+2v)/(1+v), y=4/(1+v).
    expect(map({ x: .25, y: .5 })).toEqual({ x: 2 / 1.5, y: 4 / 1.5 });
    expect(map({ x: .5, y: 0 })!.y - map({ x: .5, y: .5 })!.y).not.toBeCloseTo(map({ x: .5, y: .5 })!.y - map({ x: .5, y: 1 })!.y);
    plane.forEach((p, i) => expect(map([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }][i]!)).toEqual(p));
  });
  it('supports affine planes and rejects collapsed, concave and crossed planes', () => {
    expect(planeMap([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3 }, { x: 0, y: 3 }])!({ x: .5, y: .5 })).toEqual({ x: 1, y: 1.5 });
    expect(planeMap([plane[0], plane[0], plane[2], plane[3]])).toBeNull();
    expect(planeMap([plane[0], plane[2], plane[1], plane[3]])).toBeNull();
    expect(planeMap([plane[0], plane[1], { x: 2, y: 3.5 }, plane[3]])).toBeNull();
  });
  it('projects the circle through the plane instead of fitting an arbitrary oval', () => {
    const lines = constructionLines({ ruler: DEFAULT_RULER, plane, divisions: 2, circle: true });
    expect(lines).toHaveLength(7);
    const circle = lines.at(-1)!;
    expect(circle[0]).toEqual(planeMap(plane)!({ x: 1, y: .5 }));
    expect(circle[24]).toEqual(planeMap(plane)!({ x: .5, y: 1 }));
    expect(circle[96]!.x).toBeCloseTo(circle[0]!.x);
  });
  it('transfers a reference height at the correct depth and retains height on affine ground', () => {
    const stick = transferHeight(plane, { x: .25, y: 0 }, { x: .5, y: 1 }, 2)!;
    expect(stick).toEqual([{ x: 2, y: 2 }, { x: 2, y: 1 }]);
    const affine = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }];
    expect(transferHeight(affine, { x: .25, y: .25 }, { x: .75, y: .75 }, 2)).toEqual([{ x: 3, y: 3 }, { x: 3, y: 1 }]);
  });
  it('finds the diagonal measuring point of a calibrated receding plane', () => {
    // For the fixture homography, (t,t) tends toward (6,0) as t tends to infinity.
    const at = measuringPoint(plane)!;
    expect(at.x).toBeCloseTo(6); expect(at.y).toBeCloseTo(0);
    expect(measuringPoint([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }])).toBeNull();
  });
  it('round-trips normalized geometry, including figure height, without aliasing a preset', () => {
    const setup: PerspectiveSetup = { ruler: structuredClone(DEFAULT_RULER), plane, figure: { from: { x: .1, y: .2 }, to: { x: .8, y: .9 }, height: 2 } };
    const normalized = scaleSetup(setup, 1 / 8, 1 / 12);
    const restored = scaleSetup(normalized, 8, 12);
    expect(restored).toEqual(setup);
    restored.ruler.vps[0]!.x = 999;
    expect(setup.ruler.vps[0]!.x).not.toBe(999);
  });
  it('locks the third family toward the third vanishing point', () => {
    const assist = new AssistLock({ ...DEFAULT_RULER, kind: 'perspective', vps: [{ x: -10, y: 0 }, { x: 10, y: 0 }, { x: 0, y: -10 }], vertical: false }, { x: 2, y: 2 }, .01);
    const [p] = assist.push({ x: 1.8, y: .5 });
    expect((p!.x - 2) / (p!.y - 2)).toBeCloseTo(1 / 6);
  });
});
