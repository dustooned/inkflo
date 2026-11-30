import { describe, expect, it } from 'vitest';
import { readingTrack, reviewValues } from './review';
import { newBook, PT } from '../doc/model';
import { newLetter, readingOrderIssues } from './lettering';
import { derivePanels } from './carve';

describe('comic review', () => {
  it('groups preview values with adjustable thresholds and retains alpha', () => {
    const two = new Uint8ClampedArray([80, 80, 80, 100, 150, 150, 150, 255]);
    reviewValues(two, 'two', 100);
    expect([...two]).toEqual([0, 0, 0, 100, 255, 255, 255, 255]);
    const three = new Uint8ClampedArray([20, 20, 20, 255, 128, 128, 128, 255, 240, 240, 240, 0]);
    reviewValues(three, 'three');
    expect([...three]).toEqual([0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 0]);
  });
  it('uses luminance for grayscale and leaves original previews untouched', () => {
    const original = new Uint8ClampedArray([255, 0, 0, 64]);
    reviewValues(original, 'original'); expect([...original]).toEqual([255, 0, 0, 64]);
    reviewValues(original, 'gray'); expect([...original]).toEqual([54, 54, 54, 64]);
  });
  it('rehearses script order even when balloons are positioned in reverse', () => {
    const b = newBook('Review'), p = b.pages[0]!;
    p.beats = [{ id: 'beat', desc: '', lines: ['A: First', 'B: Second'] }];
    const first = newLetter(b, { x: 3 * PT, y: PT }, 'speech', { beat: p.beats[0]!, index: 0 });
    const second = newLetter(b, { x: PT, y: PT }, 'speech', { beat: p.beats[0]!, index: 1 });
    p.balloons = [second, first];
    expect(readingTrack(p, derivePanels(p)).map((l) => l.id)).toEqual([first.id, second.id]);
    expect(readingOrderIssues(p, derivePanels(p))).toHaveLength(1);
    expect(readingOrderIssues(p, derivePanels(p), true)).toHaveLength(0);
  });
  it('orders unlinked balloons in the book reading direction without mutating their array', () => {
    const b = newBook('Review'), p = b.pages[0]!;
    const left = newLetter(b, { x: PT, y: PT }, 'speech'), right = newLetter(b, { x: 3 * PT, y: PT }, 'speech');
    p.balloons = [left, right];
    expect(readingTrack(p, derivePanels(p), true)).toEqual([right, left]);
    expect(p.balloons).toEqual([left, right]);
  });
  it('keeps continuation balloons with their script line during rehearsal', () => {
    const b = newBook('Review'), p = b.pages[0]!;
    p.beats = [{ id: 'beat', desc: '', lines: ['A: First part', 'B: Next line'] }];
    const first = newLetter(b, { x: PT, y: PT }, 'speech', { beat: p.beats[0]!, index: 0 });
    const next = newLetter(b, { x: 3 * PT, y: PT }, 'speech', { beat: p.beats[0]!, index: 1 });
    const continuation = newLetter(b, { x: 2 * PT, y: PT }, 'speech');
    continuation.continuation = { after: first.id, join: 'separate' };
    p.balloons = [first, next, continuation];
    expect(readingTrack(p, derivePanels(p))).toEqual([first, continuation, next]);
  });
});
