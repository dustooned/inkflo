import type { Psd } from 'ag-psd';
import { describe, expect, it } from 'vitest';
import { importGeometry, importKind, importSelection, MAX_IMPORT_PAGES, type ImportOptions } from './importplan';
import { inspectPsd } from './psdimport';

const opts = (over: Partial<ImportOptions> = {}): ImportOptions => ({ dpi: 300, sourceDpi: 300, size: 'source', bookWidth: 6, bookHeight: 9, fit: 'contain', layers: true, reduce: true, ...over });

describe('page selection', () => {
  it('reads numbers and ranges in the order typed, without repeats', () => {
    expect(importSelection('3, 1-2, 2', 5)).toEqual([2, 0, 1]);
    expect(importSelection(' ', 5)).toEqual([]);
  });
  it('refuses pages outside the document and backwards ranges', () => {
    expect(() => importSelection('0', 5)).toThrow('from 1 to 5');
    expect(() => importSelection('6', 5)).toThrow('from 1 to 5');
    expect(() => importSelection('4-2', 5)).toThrow('increasing');
    expect(() => importSelection('a', 5)).toThrow('page numbers');
    expect(() => importSelection(`1-${MAX_IMPORT_PAGES + 1}`, 999)).toThrow(`up to ${MAX_IMPORT_PAGES}`);
  });
});

describe('import geometry', () => {
  it('keeps the source size from its dpi, or its physical size', () => {
    const g = importGeometry({ width: 1800, height: 2700 }, opts());
    expect([g.width, g.height]).toEqual([6, 9]);
    expect([g.rasterWidth, g.rasterHeight]).toEqual([1800, 2700]);
    const pdf = importGeometry({ width: 288, height: 432, vector: true, physical: { width: 4, height: 6 } }, opts());
    expect([pdf.width, pdf.height, pdf.rasterWidth]).toEqual([4, 6, 1200]);
  });
  it('fits inside the book page, centred, or fills it', () => {
    const inside = importGeometry({ width: 3000, height: 3000 }, opts({ size: 'book' }));
    expect([inside.width, inside.height, inside.artWidth, inside.artHeight, inside.x, inside.y]).toEqual([6, 9, 6, 6, 0, 1.5]);
    const fill = importGeometry({ width: 3000, height: 3000 }, opts({ size: 'book', fit: 'cover' }));
    expect([fill.artWidth, fill.artHeight, fill.x]).toEqual([9, 9, -1.5]);
  });
  it('never enlarges a raster, but renders a PDF at the book resolution', () => {
    expect(importGeometry({ width: 600, height: 900 }, opts({ size: 'book' })).rasterWidth).toBe(600);
    expect(importGeometry({ width: 432, height: 648, vector: true, physical: { width: 6, height: 9 } }, opts()).rasterWidth).toBe(1800);
  });
  it('reduces oversized art and says so', () => {
    const g = importGeometry({ width: 432, height: 648, vector: true, physical: { width: 30, height: 45 } }, opts({ dpi: 600 }));
    expect(g.reduced).toBe(true);
    expect(Math.max(g.rasterWidth, g.rasterHeight)).toBeLessThanOrEqual(8192);
    expect(g.rasterWidth * g.rasterHeight).toBeLessThanOrEqual(16_000_000);
  });
  it('refuses pages over 100 inches and bad numbers', () => {
    expect(() => importGeometry({ width: 100, height: 100 }, opts({ sourceDpi: 0.5 }))).toThrow('100 inches');
    expect(() => importGeometry({ width: 0, height: 100 }, opts())).toThrow('positive');
  });
});

describe('file kinds', () => {
  it('accepts PDF, PSD and images and explains the rest', () => {
    expect(['a.PDF', 'b.psd', 'c.jpeg', 'd.webp'].map(importKind)).toEqual(['pdf', 'psd', 'image', 'image']);
    expect(() => importKind('x.procreate')).toThrow('export a PSD');
    expect(() => importKind('x.eps')).toThrow('PDF');
    expect(() => importKind('x.clip')).toThrow('PDF, PSD');
  });
});

describe('PSD layers', () => {
  const layer = (over: Record<string, unknown> = {}) => ({ name: 'Ink', left: 0, top: 0, right: 10, bottom: 10, imageData: {}, ...over });
  const psd = (children: unknown[], over: Record<string, unknown> = {}) => ({ width: 100, height: 100, children, ...over }) as unknown as Psd;

  it('keeps plain pixel layers with their folder name and visibility', () => {
    const r = inspectPsd(psd([layer(), { name: 'Colour', hidden: true, children: [layer({ name: 'Flat' })] }]));
    expect(r.layered).toBe(true);
    expect(r.leaves.map((l) => [l.source.name, l.path, l.groupVisible])).toEqual([['Ink', 'Imported artwork', true], ['Flat', 'Colour', false]]);
  });
  it('falls back to the flattened picture for masks, effects and blend modes', () => {
    for (const odd of [{ mask: {} }, { effects: {} }, { blendMode: 'multiply' }, { clipping: true }]) {
      const r = inspectPsd(psd([layer(odd)]));
      expect(r.layered).toBe(false);
      expect(r.warnings.length).toBeGreaterThan(0);
    }
  });
  it('notes CMYK and deep colour, and refuses huge documents', () => {
    expect(inspectPsd(psd([layer()], { colorMode: 4, bitsPerChannel: 16 })).warnings.join(' ')).toMatch(/CMYK.*8-bit/s);
    expect(() => inspectPsd(psd([], { width: 10000, height: 10000 }))).toThrow('64 megapixels');
  });
});
