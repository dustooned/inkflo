import { h } from './dom';
import { icon, type IconName } from './icons';
import { popover } from './popover';

/**
 * Minimal: the page fills the screen and four corner bubbles hold everything else.
 *  - top left: the tools (one tap), Undo and Redo
 *  - top right: the current tool's settings (the desk's own settings bar, lent to the bubble)
 *  - bottom left: page, desks, interface and export
 *  - bottom right: the desk's panel (Layers in Draw, the balloon inspector in Caption)
 * Nothing is rebuilt: the bubbles lend the desk's real controls and give them back on close,
 * so every tool and setting behaves exactly as in Studio.
 */
export interface CornerHooks {
  tools: HTMLElement;
  settings: HTMLElement;
  panel: HTMLElement;
  panelName: string;
  panelIcon: IconName;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  /** The bottom-left menu's items, built when it opens. */
  pageItems(close: () => void): HTMLElement[];
}

export interface Corners { el: HTMLElement; refresh(): void; close(): void }

const bubble = (label: string, name: IconName, extra: Record<string, string> = {}) =>
  h('button', { type: 'button', class: 'corner-bubble', 'aria-label': label, title: label, ...extra }, icon(name, 22));

export function cornerBubbles(o: CornerHooks): Corners {
  let closeOpen: (() => void) | null = null;
  const track = (anchor: HTMLButtonElement, close: () => void) => {
    anchor.setAttribute('aria-expanded', 'true');
    closeOpen = close;
  };
  const untrack = (anchor: HTMLButtonElement) => () => {
    anchor.setAttribute('aria-expanded', 'false');
    closeOpen = null;
  };
  /** Show a real desk element in a bubble, then put it back where it was. */
  const lend = (anchor: HTMLButtonElement, node: HTMLElement, label: string, side: 'below' | 'above', cls: string) => {
    const home = document.createComment(label);
    node.before(home);
    const holder = h('div', { class: `corner-pop ${cls}` }, node);
    const close = popover(anchor, holder, side, label, () => { home.replaceWith(node); untrack(anchor)(); });
    track(anchor, close);
  };

  const toolBtn = bubble('Tools', 'brush', { 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
  const undo = bubble('Undo', 'undo');
  const redo = bubble('Redo', 'redo');
  undo.addEventListener('click', () => o.undo());
  redo.addEventListener('click', () => o.redo());
  toolBtn.addEventListener('click', () => {
    if (closeOpen) { closeOpen(); return; }
    const real = [...o.tools.querySelectorAll<HTMLButtonElement>('button.tool')].filter((b) => !b.hidden);
    const items = real.map((b) => {
      const name = b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '';
      const svg = b.querySelector('svg')?.cloneNode(true) as SVGElement | undefined;
      return h('button', {
        type: 'button', class: 'item corner-tool', role: 'menuitemradio', 'aria-checked': String(b.getAttribute('aria-pressed') === 'true'),
        onclick: () => { close(); b.click(); },
      }, svg ?? null, h('span', {}, name.replace(/:.*$/, '')));
    });
    const close = popover(toolBtn, h('div', { class: 'chrome-menu corner-tools', role: 'menu', 'aria-label': 'Tools' }, items), 'below', 'Tools', untrack(toolBtn));
    track(toolBtn, close);
    (items.find((i) => i.getAttribute('aria-checked') === 'true') ?? items[0])?.focus();
  });

  const settingsBtn = bubble('Tool settings', 'customize', { 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
  settingsBtn.addEventListener('click', () => {
    if (closeOpen) { closeOpen(); return; }
    lend(settingsBtn, o.settings, 'Tool settings', 'below', 'corner-settings');
  });

  const pageBtn = bubble('Page and desks', 'book', { 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
  pageBtn.addEventListener('click', () => {
    if (closeOpen) { closeOpen(); return; }
    let close: () => void = () => {};
    const menu = h('div', { class: 'chrome-menu', role: 'menu', 'aria-label': 'Page and desks' }, o.pageItems(() => close()));
    close = popover(pageBtn, menu, 'above', 'Page and desks', untrack(pageBtn));
    track(pageBtn, close);
    menu.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
  });

  const panelBtn = bubble(o.panelName, o.panelIcon, { 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
  panelBtn.addEventListener('click', () => {
    if (closeOpen) { closeOpen(); return; }
    lend(panelBtn, o.panel, o.panelName, 'above', 'corner-panel');
  });

  const el = h('div', { class: 'corner-space' },
    h('div', { class: 'corner-dock', 'data-corner': 'top-left', role: 'group', 'aria-label': 'Tools and history' }, toolBtn, undo, redo),
    h('div', { class: 'corner-dock', 'data-corner': 'top-right' }, settingsBtn),
    h('div', { class: 'corner-dock', 'data-corner': 'bottom-left' }, pageBtn),
    h('div', { class: 'corner-dock', 'data-corner': 'bottom-right' }, panelBtn));

  const refresh = () => {
    undo.disabled = !o.canUndo();
    redo.disabled = !o.canRedo();
    // the Tools bubble wears the current tool's icon and name
    const on = o.tools.querySelector<HTMLButtonElement>('button.tool[aria-pressed="true"]');
    const name = (on?.getAttribute('aria-label') ?? 'Tools').replace(/:.*$/, '');
    toolBtn.setAttribute('aria-label', `Tools: ${name}`);
    toolBtn.title = `Tools: ${name}`;
    const svg = on?.querySelector('svg');
    if (svg) toolBtn.replaceChildren(svg.cloneNode(true));
  };
  refresh();
  return { el, refresh, close: () => closeOpen?.() };
}
