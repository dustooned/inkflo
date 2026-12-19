import { expect, it } from 'vitest';
import { newBook, PT, type TextFrame } from '../doc/model';
import { defaultCaption } from '../engine/lettering/spec';
import { DEFAULT_TYPE, layoutType } from '../render/typeset';
import { derivePanels } from './carve';
import { preflightPage } from './preflight';
import { printOf } from './printkinds';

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

it("checks lettering against the page's own safe area", () => {
  const book = newBook('Safe'), page = book.pages[0]!;
  page.balloons = [{ id: 'l', cap: defaultCaption(100, 100, 'speech') }];
  // 0.3 in from the trim: inside the book's 0.25 in, outside a 0.5 in page setting
  const box = () => ({ x0: 0.3 * PT, y0: 0.3 * PT, x1: 100, y1: 100 });
  const outside = () => preflightPage(book, page, derivePanels(page), box).some((c) => /outside the safe area/.test(c.text));
  expect(outside()).toBe(false);
  page.print = { safe: 0.5 };
  expect(outside()).toBe(true);
});

it('warns when the pages are not the size of the chosen book format', () => {
  const book = newBook('Format'), page = book.pages[0]!;
  const warned = () => preflightPage(book, page, derivePanels(page), () => ({ x0: 0, y0: 0, x1: 1, y1: 1 })).some((c) => c.code === 'format-size');
  book.print = { ...printOf(book), kind: 'gn-6x9' };
  page.widthIn = 6; page.heightIn = 9;
  expect(warned()).toBe(false);
  page.widthIn = 6.625; page.heightIn = 10.1875;
  expect(warned()).toBe(true);
  book.print = { ...printOf(book), kind: 'custom' };
  expect(warned()).toBe(false);
});
