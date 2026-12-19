import { h, toast } from './dom';
import { keyText } from './keycap';
import { popover } from './popover';
import { prefs, setPrefs, type Layout } from './prefs';

/**
 * One place to choose how much of the interface shows. Each choice says what it shows, so a
 * student never has to guess what a toggle will do (four differently named toggles did this).
 */
export const INTERFACE_STYLES: { id: Layout; name: string; what: string }[] = [
  { id: 'minimal', name: 'Minimal', what: 'Just the page, with four corner bubbles: tools, settings, pages and layers. In Draw and Caption; other desks stay Studio.' },
  { id: 'studio', name: 'Studio', what: 'Every desk, tool and panel, with names. Best on a computer.' },
  { id: 'simple', name: 'Simple', what: 'Draw with big buttons and fewer controls. Best on a tablet. Other desks stay Studio.' },
  { id: 'focus', name: 'Focus', what: 'Just the page. Controls float at the edges and hide while you draw.' },
];

export function interfaceName(layout: Layout = prefs().layout): string {
  return INTERFACE_STYLES.find((s) => s.id === layout)?.name ?? 'Studio';
}

/** A short menu of the styles beside `anchor`; picking one applies it at once. */
export function chooseInterface(anchor: HTMLElement): () => void {
  const now = prefs().layout;
  const key = keyText('key.layout');
  const items = INTERFACE_STYLES.map((s) => h('button', {
    class: 'item interface-choice', type: 'button', role: 'menuitemradio', 'aria-checked': String(s.id === now),
    onclick: () => {
      close();
      if (s.id !== prefs().layout) {
        setPrefs({ layout: s.id });
        toast(`Interface: ${s.name}`, 1400);
      }
    },
  }, h('span', { class: 'item-text' }, h('b', {}, s.name), h('small', {}, s.what))));
  const menu = h('div', { class: 'chrome-menu interface-menu', role: 'menu', 'aria-label': 'Interface' },
    items,
    key ? h('p', { class: 'note interface-key' }, `${key} switches Focus on and off.`) : null);
  const close = popover(anchor, menu, 'below', 'Interface');
  (items.find((b) => b.getAttribute('aria-checked') === 'true') ?? items[0])?.focus();
  return close;
}
