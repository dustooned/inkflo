import { describe, expect, it } from 'vitest';
import { onStates } from './onstates';

const ids = (input: Parameters<typeof onStates>[0]) => onStates(input).map((s) => s.id);

describe('what is switched on', () => {
  it('is empty when everything is normal', () => {
    expect(onStates({})).toEqual([]);
    expect(onStates({ symmetry: 'off', ruler: 'off', guide: 'off', snapGuide: false, finger: true, pinnedLayer: null })).toEqual([]);
  });

  it('lists only the settings that are not normal, in a steady order', () => {
    expect(ids({ finger: false, symmetry: 'vertical', pinnedLayer: 'Ink', ruler: 'parallel', transparentColour: true, guide: 'thirds', snapGuide: true, lockAlpha: true, clipBelow: true }))
      .toEqual(['layer', 'lock', 'clip', 'symmetry', 'ruler', 'snap', 'transparent', 'finger']);
  });

  it('only mentions snapping when a guide is actually chosen', () => {
    expect(ids({ snapGuide: true, guide: 'off' })).toEqual([]);
    expect(onStates({ snapGuide: true, guide: 'thirds' })[0]!.text).toBe('Snapping to thirds');
    expect(onStates({ snapGuide: true, guide: 'rabatment' })[0]!.text).toBe('Snapping to rabatment squares');
  });

  it('says what a tap does and what happened, in plain words', () => {
    const [s] = onStates({ symmetry: 'radial' });
    expect(s).toMatchObject({ text: 'Symmetry: radial', done: 'Symmetry off.' });
    expect(s!.label).toBe('Symmetry: radial. Tap to turn it off.');
    expect(onStates({ pinnedLayer: 'Colour 2' })[0]!.text).toBe('Drawing on Colour 2');
  });
});
