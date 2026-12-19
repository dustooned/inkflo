import type { Studio } from '../app/studio';
import { findLayer, type Page } from '../doc/model';
import { confirmDialog, toast } from './dom';

const pending = new WeakSet<Studio>();

/** Delete a whole layer through the book's history, retaining its pixels for undo. */
export async function deleteLayer(studio: Studio, page: Page, id: string): Promise<boolean> {
  if (pending.has(studio) || studio.drawing) return false;
  const book = studio.book;
  const available = () => book === studio.book && book?.pages.includes(page) ? findLayer(page, id) : null;
  const item = available();
  if (!item) return false;
  if (item.layer.locked || item.group.locked) { toast('Unlock the layer and its group before deleting it.'); return false; }
  pending.add(studio);
  try {
    const image = !!item.layer.image;
    if (!(await confirmDialog(image ? 'Delete image?' : 'Delete layer?', `“${item.layer.name}” is removed from the page. Undo brings it back.`, 'Delete'))) return false;
    const current = available();
    if (!current || current.layer.locked || current.group.locked || studio.drawing) return false;
    const art = studio.art.get(page.id);
    if (art) studio.pinDrawn(art);
    studio.editPage(page, image ? 'Delete image' : 'Delete layer', ['groups'], p => {
      const found = findLayer(p, id);
      if (found) found.group.layers = found.group.layers.filter(layer => layer.id !== id);
    });
    return true;
  } finally { pending.delete(studio); }
}

export function isLayerDeleteKey(e: KeyboardEvent): boolean {
  return !e.defaultPrevented && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey
    && (e.key === 'Delete' || e.key === 'Backspace')
    && !(e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]'));
}
