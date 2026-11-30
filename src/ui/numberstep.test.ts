import { describe, expect, it } from 'vitest';
import { incrementNumber } from './numberstep';

describe('numeric increments', () => {
  it('steps decimal values without floating point tails or dropping typed precision', () => {
    expect(incrementNumber(.2, 1, .1)).toBe(.3);
    expect(incrementNumber(6.625, 1, .1)).toBe(6.725);
    expect(incrementNumber(6.625, -1, .1)).toBe(6.525);
  });
  it('clamps both ends including a final partial step', () => {
    expect(incrementNumber(.98, 1, .05, 0, 1)).toBe(1);
    expect(incrementNumber(0, -1, .05, 0, 1)).toBe(0);
    expect(incrementNumber(32, 1, 1, 1, 32)).toBe(32);
  });
  it('recovers an empty numeric entry and ignores invalid increment sizes', () => {
    expect(incrementNumber(NaN, 1, .1, -2, 5)).toBe(-1.9);
    expect(incrementNumber(NaN, 1, 1)).toBe(1);
    expect(incrementNumber(3, 1, 0, 0, 5)).toBe(3);
  });
});
