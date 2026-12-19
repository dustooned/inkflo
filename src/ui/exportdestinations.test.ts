import { describe, expect, it } from 'vitest';
import { newBook } from '../doc/model';
import type { Check } from '../geom/preflight';
import { DESTINATIONS, destinationById, destinationFits, exportChecklist, nextSteps } from './exportdestinations';

const warn = (text: string): Check => ({ level: 'warn', text });

describe('export destinations', () => {
  it('every destination but "Not sure yet" picks an export, and fits it', () => {
    for (const d of DESTINATIONS) {
      if (d.id === 'none') { expect(d.export).toBeUndefined(); continue; }
      expect(d.export).toBeDefined();
      expect(destinationFits(d, d.export!, d.print ?? 'shop')).toBe(true);
    }
    expect(destinationFits(destinationById('booklet'), 'print', 'shop')).toBe(false);
    expect(destinationById('nonsense').id).toBe('none');
  });

  it('the check list words warnings per page, keeps paper-only ones out of screen exports, and caps the list', () => {
    const book = newBook('Untitled');
    book.pages.push({ ...book.pages[0]!, id: 'p2' });
    const checks = () => [warn('No ink on this page yet.'), warn('Art is 150 dpi; print wants 300 or more.'), { level: 'ok' as const, text: 'fine' }];
    const screen = exportChecklist(book, [0, 1], 'pdf', destinationById('class'), checks);
    expect(screen.map((i) => i.text)).toEqual(['Page 1: No ink on this page yet.', 'Page 2: No ink on this page yet.']);
    const paper = exportChecklist(book, [0, 1], 'print', destinationById('printshop'), checks);
    expect(paper).toHaveLength(4);
    book.pages.push({ ...book.pages[0]!, id: 'p3' });
    const capped = exportChecklist(book, [0, 1, 2], 'print', destinationById('printshop'), checks);
    expect(capped).toHaveLength(5);
    expect(capped.at(-1)!.text).toBe('And 2 more. Advanced lists them all.');
    const site = exportChecklist(book, [0], 'website', destinationById('site'), () => []);
    expect(site.some((i) => /Untitled/.test(i.text))).toBe(true);
    const clean = exportChecklist({ ...book, title: 'Train' }, [0], 'image', destinationById('none'), () => []);
    expect(clean).toEqual([{ level: 'ok', text: 'Nothing to fix.' }]);
  });

  it('next steps follow the destination first, then the kind of file', () => {
    expect(nextSteps('print', destinationById('booklet'), 'booklet').join(' ')).toMatch(/double-sided/);
    expect(nextSteps('scroll', destinationById('webtoon'), 'shop').join(' ')).toMatch(/episode/);
    expect(nextSteps('website', destinationById('none'), 'shop').join(' ')).toMatch(/Nothing is online yet/);
  });
});
