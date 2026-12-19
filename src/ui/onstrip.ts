import type { OnState } from '../geom/onstates';
import { h } from './dom';

/** One chip: what is on, and what a tap does about it. */
export interface StripItem extends OnState {
  run(): void;
}

/**
 * The strip in the corner of the stage listing what is switched on (symmetry, a pinned layer, a
 * ruler…). It is empty, and hidden, while everything is normal. A tap turns that one setting off and
 * says so. Not a live region: the sentence goes to the hint bar, which is.
 */
export function onStrip(say: (text: string) => void) {
  const el = h('div', { class: 'onstrip', role: 'group', 'aria-label': 'What is switched on', hidden: true });
  let shown = '';
  // the strip sits on the stage: a press on a chip must not start a stroke or a gesture
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  return {
    el,
    update(items: StripItem[]): void {
      const key = items.map((i) => i.id + i.text).join('|');
      el.hidden = !items.length;
      if (key === shown) return;
      shown = key;
      el.replaceChildren(...items.map((item) => h('button', {
        class: 'onchip', type: 'button', 'data-state': item.id, 'aria-label': item.label, title: item.label,
        onclick: () => { item.run(); say(item.done); },
      }, h('span', {}, item.text), h('b', { 'aria-hidden': 'true' }, '×'))));
    },
  };
}
