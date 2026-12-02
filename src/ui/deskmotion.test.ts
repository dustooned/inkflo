import { describe, expect, it } from 'vitest';
import { HOME_VIEW } from './canvasview';
import { easeOutCubic, forgetViews, glideView, lerpView, recallView, rememberView, viewGroup } from './deskmotion';

describe('desk motion', () => {
  it('eases out and stays inside 0..1', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(9)).toBe(1);
  });

  it('turns the short way round', () => {
    const a = { zoom: 1, panX: 0, panY: 0, angle: 170 };
    const b = { zoom: 3, panX: 100, panY: -40, angle: -170 };
    const mid = lerpView(a, b, 0.5);
    expect([mid.zoom, mid.panX, mid.panY]).toEqual([2, 50, -20]);
    expect(Math.abs(mid.angle)).toBe(180);
    expect(lerpView(a, b, 1).angle).toBeCloseTo(-170);
  });

  it('shares one view across Layout, Draw and Caption, but not Script or Print', () => {
    forgetViews();
    rememberView('p1', 'draw', { zoom: 2.5, panX: 10, panY: 20, angle: 30 });
    expect(recallView('p1', 'caption').zoom).toBe(2.5);
    expect(recallView('p1', 'layout').panX).toBe(10);
    expect(recallView('p1', 'print')).toEqual(HOME_VIEW);
    expect(recallView('p1', 'script')).toEqual(HOME_VIEW);
    expect(recallView('p2', 'draw')).toEqual(HOME_VIEW);
    expect(viewGroup('print')).toBe('print');
    forgetViews();
    expect(recallView('p1', 'draw')).toEqual(HOME_VIEW);
  });

  it('recall hands back a copy', () => {
    forgetViews();
    rememberView('p1', 'draw', { zoom: 2, panX: 0, panY: 0, angle: 0 });
    recallView('p1', 'draw').zoom = 7;
    expect(recallView('p1', 'draw').zoom).toBe(2);
    forgetViews();
  });

  it('lands at once with reduced motion or nothing to move', () => {
    const view = { ...HOME_VIEW };
    let asked = 0;
    const to = { zoom: 2, panX: 5, panY: 5, angle: 10 };
    const g = glideView(view, HOME_VIEW, to, () => { asked++; }, { reduce: true });
    expect(g.running).toBe(false);
    expect(view).toEqual(to);
    const v2 = { ...to };
    expect(glideView(v2, to, to, () => { asked++; }, { reduce: false }).running).toBe(false);
    expect(asked).toBe(0);
  });
});
