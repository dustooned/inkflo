/**
 * The keyboard's place. Desks, bars and menus rebuild themselves, so the control you just pressed is
 * often gone, and the browser then drops focus at the top of the page. When that happens after a key
 * press, focus goes back to the same control, or to the one in its place, or to what opened the menu
 * or dialog that closed. After a tap or click nothing is moved: Space and the letter keys stay the
 * canvas's (WCAG 2.4.3).
 */
const CONTROLS = 'button, a[href], input, select, textarea, summary, [tabindex]';
const GROUPS = '[role="toolbar"], [role="group"], [role="menu"], [role="radiogroup"], [role="tablist"], [role="dialog"], nav, header, footer, main, [role="main"], dialog, .bar, .ctx';
const SURFACE = 'dialog[open], .pop';

interface Stop { el: HTMLElement; name: string; group: string; index: number; surface: HTMLElement | null }

const shown = (e: HTMLElement) => e.isConnected && e.getClientRects().length > 0 && !(e as HTMLButtonElement).disabled;
const nameOf = (e: Element | null) => e?.getAttribute('aria-label') || e?.textContent?.trim() || '';
const groupOf = (e: HTMLElement): Element | null => e.parentElement?.closest(GROUPS) ?? null;
const groupKey = (g: Element | null) => (g ? `${g.tagName} ${g.getAttribute('role') ?? ''} ${g.getAttribute('aria-label') ?? g.classList[0] ?? ''}` : '');
const controls = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>(CONTROLS)].filter(shown);
const topSurface = () => [...document.querySelectorAll<HTMLElement>(SURFACE)].filter(shown).pop() ?? null;

function stopAt(el: HTMLElement): Stop {
  const group = groupOf(el);
  return { el, name: nameOf(el), group: groupKey(group), index: group ? controls(group).indexOf(el) : -1, surface: el.closest<HTMLElement>(SURFACE) };
}

/** Where a past stop is now: itself, its namesake in the same group, or whatever took its place there. */
function find(stop: Stop, root: ParentNode): HTMLElement | null {
  if (shown(stop.el) && root.contains(stop.el)) return stop.el;
  // a control of a menu or dialog that has closed has no place to go back to
  if (stop.surface && !stop.surface.isConnected && !topSurface()) return null;
  const groups = [...root.querySelectorAll(GROUPS), ...(root instanceof Element ? [root] : [])].filter((g) => groupKey(g) === stop.group);
  for (const g of groups) {
    const twin = controls(g).find((e) => nameOf(e) === stop.name);
    if (twin) return twin;
  }
  const list = groups[0] ? controls(groups[0]) : [];
  return stop.index >= 0 ? list[Math.min(stop.index, list.length - 1)] ?? null : null;
}

export function installFocusKeeper(): void {
  let trail: Stop[] = [];
  let keyboard = false;
  let turn = 0;

  const restore = (last: boolean) => {
    if (!keyboard || (document.activeElement && document.activeElement !== document.body)) return;
    const surface = topSurface(), root: ParentNode = surface ?? document;
    for (const stop of [...trail].reverse()) {
      const el = find(stop, root);
      if (el) { el.focus({ preventScroll: true }); if (document.activeElement === el) return; }
    }
    // nothing like it any more: the dialog's first control, or the desk itself
    if (last) (surface ? controls(surface)[0] : document.querySelector<HTMLElement>('[role="main"], main'))?.focus({ preventScroll: true });
  };

  document.addEventListener('pointerdown', () => { keyboard = false; turn++; }, true);
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLElement) || !el.matches(CONTROLS)) return;
    trail = trail.filter((s) => s.el !== el && (s.el.isConnected || !s.surface || s.surface.isConnected)).slice(-11);
    trail.push(stopAt(el));
  });
  document.addEventListener('keydown', (e) => {
    const from = document.activeElement;
    if (e.key === 'Tab') keyboard = true;
    if (!(from instanceof HTMLElement) || from === document.body) return;
    if (from.matches(':focus-visible') && !from.matches('input:not([type="checkbox"], [type="radio"], [type="range"]), textarea')) keyboard = true;
    if (!keyboard) return;
    // rebuilt at once, on the next frame, or when a desk or dialog has loaded; a newer key takes over
    const mine = ++turn;
    for (const ms of [0, 60, 250, 700]) setTimeout(() => {
      // still on the page but let go on purpose (Enter in a number field): leave it
      if (mine === turn && !(from.isConnected && shown(from))) restore(ms === 700);
    }, ms);
  }, true);
}
