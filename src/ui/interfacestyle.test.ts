import { describe, expect, it } from 'vitest';
import { INTERFACE_STYLES, interfaceName } from './interfacestyle';

describe('interface styles', () => {
  it('names every layout once and says what each shows', () => {
    expect(INTERFACE_STYLES.map((s) => s.id)).toEqual(['minimal', 'studio', 'simple', 'focus']);
    for (const s of INTERFACE_STYLES) expect(s.what.length).toBeGreaterThan(20);
    expect(interfaceName('focus')).toBe('Focus');
  });
});
