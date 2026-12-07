import { expect, it } from 'vitest';
import { newBook, type TextFrame } from '../doc/model';
import { DEFAULT_TYPE, layoutType } from '../render/typeset';
import { derivePanels } from './carve';
import { preflightPage } from './preflight';

it('targets each overflowing frame by identity and clears the issue when it fits', () => {
  const book = newBook('Overflow'), page = book.pages[0]!;
  const f: TextFrame = { ...DEFAULT_TYPE, id: 'long', x: 0, y: 0, w: 1, h: 1, text: 'w'.repeat(100) };
  page.texts = [f, { ...f, id: 'short', text: 'Hello', w: 4 }];
  const check = () => preflightPage(book, page, derivePanels(page), () => ({ x0: 0, y0: 0, x1: 1, y1: 1 }),
    (frame) => layoutType(frame, 72, (text, size) => text.length * size / 2)).filter((c) => c.code === 'text-overflow');
  expect(check()).toEqual([expect.objectContaining({ level: 'warn', target: { pageId: page.id, frameId: 'long' } })]);
  f.text = 'Hello';
  expect(check()).toEqual([]);
});
