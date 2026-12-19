import { sheetOf, type Book, type Page } from '../doc/model';
import { derivePanels } from '../geom/carve';
import { preflightPage } from '../geom/preflight';
import { letterBox } from '../render/caption';
import { measureTypeLayout } from '../render/typeset';

/** Browser-side print checks share the renderer's exact text metrics. */
export function printChecks(book: Book, page: Page) {
  return preflightPage(book, page, derivePanels(page), (letter) => letterBox(letter, sheetOf(book), page.widthIn, page.heightIn), measureTypeLayout);
}

export function openTextFrame(bookId: string, pageId: string, frameId: string): void {
  const hash = '#desk/' + [bookId, pageId, 'caption', 'text', frameId].map(encodeURIComponent).join('/');
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export function requestedTextFrame(book: Book, page: Page): string | null {
  try {
    const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    return parts[0] === 'desk' && parts[1] === book.id && parts[2] === page.id && parts[3] === 'caption' && parts[4] === 'text'
      ? page.texts?.find((frame) => frame.id === parts[5])?.id ?? null : null;
  } catch { return null; }
}
