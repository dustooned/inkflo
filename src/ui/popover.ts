import { h, seg, slider } from './dom';
import { openGestureControls } from './gesturecontrols';
import { keyText } from './keycap';
import { INTERFACE_STYLES } from './interfacestyle';
import { prefs, setPrefs, type Backdrop, type Layout, type Theme } from './prefs';

let open: { el: HTMLElement; close: () => void } | null = null;

/**
 * Show a popover next to an anchor. Closes on Escape, an outside click, or when another opens.
 * Focus moves into it and returns to the anchor on close.
 */
export function popover(anchor: HTMLElement, content: HTMLElement, side: 'right' | 'below' | 'above' | 'left' = 'below', label = 'Menu', onClose?: () => void): () => void {
  open?.close();
  const compact = anchor.closest('.screen.focus, .screen.simple, .pop.compact-pop');
  const el = h('div', { class: compact ? 'pop compact-pop' : 'pop', role: 'dialog', 'aria-label': label }, content);
  document.body.append(el);
  const r = anchor.getBoundingClientRect();
  // a tall menu stays on its side of the anchor and scrolls, rather than running off the screen
  // or sliding up over the button that opened it (it may cover it only when the room is tiny)
  const room = side === 'below' ? window.innerHeight - r.bottom - 14 : side === 'above' ? r.top - 14 : window.innerHeight - 16;
  el.style.maxHeight = `${Math.max(Math.min(240, window.innerHeight - 16), room)}px`;
  const w = el.offsetWidth;
  const hgt = el.offsetHeight;
  let x = side === 'right' ? r.right + 8 : side === 'left' ? r.left - w - 8 : r.left;
  let y = side === 'below' ? r.bottom + 6 : side === 'above' ? r.top - hgt - 6 : r.top;
  x = Math.max(8, Math.min(window.innerWidth - w - 8, x));
  y = Math.max(8, Math.min(window.innerHeight - hgt - 8, y));
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  const onDown = (e: PointerEvent) => {
    if (e.target instanceof Element && e.target.closest('dialog[open]')) return;
    if (!el.contains(e.target as Node) && !anchor.contains(e.target as Node)) close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      anchor.focus();
    }
  };
  function close(): void {
    if (open?.el !== el) return;
    el.remove();
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
    open = null;
    onClose?.();
  }
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onKey, true);
  open = { el, close };
  [...el.querySelectorAll<HTMLElement>('button, input, select')].find((c) => c.getClientRects().length && !(c as HTMLButtonElement).disabled)?.focus();
  return close;
}

export const popoverIsOpen = () => open !== null;

export function closePopover(): void {
  open?.close();
}

/** The display menu: theme, canvas backdrop, layout. */
export function displayMenu(anchor: HTMLElement, opts: { layout?: boolean; composition?: boolean; shell?: boolean } = {}): void {
  const switchLayout = (layout: Layout) => {
    setPrefs({ layout });
    if (!opts.shell) { rebuild(); return; }
    closePopover();
    const compact = document.querySelector('.screen:is(.focus, .simple)');
    const selector = compact ? '.chrome-actions [aria-label="Display settings"], .chrome-actions [aria-label="More document actions"]'
      : '.screen .bar [aria-label="Display settings"]';
    const target = Array.from(document.querySelectorAll<HTMLElement>(selector)).find((el) => el.offsetWidth > 0);
    target?.focus();
  };
  const build = () => {
    const p = prefs();
    const vignette = h('input', { type: 'checkbox', checked: p.vignette });
    const finger = h('input', { type: 'checkbox', checked: p.fingerDrawing });
    finger.addEventListener('change', () => setPrefs({ fingerDrawing: finger.checked }));
    vignette.addEventListener('change', () => setPrefs({ vignette: vignette.checked }));
    const guide = h('select', { 'aria-label': 'Composition guides' }, GUIDES.map((g) => h('option', { value: g.id, selected: g.id === p.guide }, g.label)));
    guide.addEventListener('change', () => setPrefs({ guide: guide.value as Guide }));
    const classroom = h('input', { type: 'checkbox', checked: p.classroom });
    classroom.addEventListener('change', () => { setPrefs({ classroom: classroom.checked, ...(classroom.checked ? { layout: 'simple' as Layout } : {}) }); rebuild(); });
    const snap = h('input', { type: 'checkbox', checked: p.snapGuide });
    snap.addEventListener('change', () => setPrefs({ snapGuide: snap.checked }));
    const single = h('input', { type: 'checkbox', checked: p.singleKeys });
    single.addEventListener('change', () => setPrefs({ singleKeys: single.checked }));
    const appZoom = h('input', { type: 'checkbox', checked: p.browserZoom });
    appZoom.addEventListener('change', () => setPrefs({ browserZoom: appZoom.checked }));
    return h('div', { class: 'w-240' },
      h('h4', {}, 'Theme'),
      seg<Theme>([{ id: 'system', label: 'System', icon: 'system' }, { id: 'light', label: 'Light', icon: 'sun' }, { id: 'dark', label: 'Dark', icon: 'moon' }], p.theme, (v) => { setPrefs({ theme: v }); rebuild(); }, 'Theme'),
      h('h4', {}, 'Canvas backdrop'),
      seg<Backdrop>([{ id: 'grid', label: 'Grid', icon: 'gridLines' }, { id: 'dots', label: 'Dots', icon: 'screentone' }, { id: 'plain', label: 'Plain', icon: 'plain' }], p.backdrop, (v) => { setPrefs({ backdrop: v }); rebuild(); }, 'Backdrop'),
      h('div', { class: 'row' }, slider('Grid strength', 0, 100, 1, p.gridOpacity * 100, (v) => `${v}%`, (v) => setPrefs({ gridOpacity: v / 100 }))),
      h('div', { class: 'row' }, slider('Board brightness', -100, 100, 1, p.boardBrightness * 100, (v) => v ? `${v > 0 ? '+' : ''}${v}%` : 'Theme', (v) => setPrefs({ boardBrightness: v / 100 }))),
      h('div', { class: 'row' }, h('label', {}, vignette, 'Vignette')),
      opts.composition ? [
        h('h4', {}, 'Composition guides'),
        h('div', { class: 'row' }, guide),
        h('div', { class: 'row' }, h('label', {}, snap, 'Snap drawing to guide lines')),
      ] : null,
      opts.layout
        ? [h('div', { class: 'sep' }), h('h4', {}, 'Layout'),
          seg<Layout>([{ id: 'minimal', label: 'Minimal' }, { id: 'studio', label: 'Studio' }, { id: 'simple', label: 'Simple' }, { id: 'focus', label: 'Focus' }], p.layout, switchLayout, 'Layout'),
          h('p', { class: 'note m-0-8-6' }, INTERFACE_STYLES.find((st) => st.id === p.layout)?.what ?? ''),
          h('div', { class: 'row' }, h('label', {}, finger, 'Draw with finger')),
          h('div', { class: 'row' }, h('label', { title: 'For classes: opens Simple layout and hides code and developer tools' }, classroom, 'Classroom mode')),
          opts.shell ? h('div', {}, h('div', { class: 'row' },
            h('label', {}, 'Handedness', h('select', { 'aria-label': 'Handedness', onchange: (e) => {
              setPrefs({ handed: (e.target as HTMLSelectElement).value === 'left' ? 'left' : 'right' });
            } }, h('option', { value: 'right', selected: p.handed === 'right' }, 'Right-handed'),
              h('option', { value: 'left', selected: p.handed === 'left' }, 'Left-handed')))),
            h('p', { class: 'note m-0-8-6' }, 'Simple and Focus mirror the tools and layers. Brush controls stay on the opposite side.')) : null,
          keyText('key.layout') ? h('p', { class: 'note m-0-8-6' }, opts.shell ? h('kbd', {}, keyText('key.layout')!) : keyText('key.layout')!, ' switches between Studio and Focus.') : null]
        : null,
      h('div', { class: 'sep' }),
      h('h4', {}, 'Accessibility'),
      h('div', { class: 'row' }, h('label', { title: 'Off: letter and number keys do nothing on the desks' }, single, 'Single-key shortcuts')),
      h('div', { class: 'row' }, h('label', { title: 'On: Ctrl or Cmd with + - 0 enlarges text and buttons on every desk. Off: it zooms the canvas.' }, appZoom, 'Zoom keys enlarge the whole app')),
      h('a', { class: 'item', href: import.meta.env.BASE_URL + 'ada/index.html', target: '_blank', rel: 'noopener' }, 'Accessibility statement'),
      h('div', { class: 'sep' }),
      h('button', { class: 'item', type: 'button', onclick: () => { closePopover(); openGestureControls(); } }, 'Gestures & shortcuts…'),
    );
  };
  const holder = h('div', {}, build());
  const rebuild = () => holder.replaceChildren(build());
  popover(anchor, holder, 'below', 'Display');
}

/** The header button that opens the display menu. */
export function displayButton(layout = false, composition = false, shell = false): HTMLButtonElement {
  const b = h('button', { class: 'icon', type: 'button', 'aria-label': 'Display settings', title: 'Display: theme, backdrop, layout' }, '◐');
  b.addEventListener('click', () => displayMenu(b, { layout, composition, shell }));
  return b;
}
import { GUIDES, type Guide } from '../geom/composition';
