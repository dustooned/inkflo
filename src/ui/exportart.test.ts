import { describe, expect, it } from 'vitest';
import { primaryExports } from './exportdialog';
import { EXPORT_ART_KINDS, START_ART_KINDS } from './exportart';

describe('export cards', () => {
  it('has a picture for every Easy export', () => {
    expect([...EXPORT_ART_KINDS].sort()).toEqual(['backup', 'cbz', 'drawing', 'image', 'pdf', 'print', 'publishing', 'scroll', 'website']);
  });
  it('has a picture for every Start something card', () => {
    expect([...START_ART_KINDS].sort()).toEqual(['newBook', 'newScroll', 'newStrip', 'starter']);
  });
  it('puts the likely four first, by page shape', () => {
    expect(primaryExports(6.625, 10.187)).toEqual(['pdf', 'print', 'image', 'backup']);
    expect(primaryExports(8, 32)).toEqual(['scroll', 'website', 'image', 'backup']);
    expect(primaryExports(11, 4)).toEqual(['image', 'pdf', 'website', 'backup']);
  });
});
