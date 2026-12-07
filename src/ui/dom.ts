/** Tiny DOM helpers: no framework (CLAUDE.md rule 6). */
import { icon, type IconName } from './icons';
import { openModal } from './modal';
import { incrementNumber } from './numberstep';

type Attrs = Record<string, string | number | boolean | null | undefined | ((e: Event) => void)>;
type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, '').toLowerCase(), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'text') el.textContent = String(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function toast(message: string, ms = 2600): void {
  const el = h('div', { class: 'toast', role: 'status' }, message);
  document.body.append(el);
  setTimeout(() => el.remove(), ms);
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept });
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

export function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'book';
}

/** A labelled range slider for context bars. */
export function slider(label: string, min: number, max: number, step: number, value: number, fmt: (v: number) => string, onInput: (v: number) => void, onCommit?: (v: number) => void): HTMLElement {
  const out = h('b', {}, fmt(value));
  const input = h('input', { type: 'range', min, max, step, value, 'aria-label': label });
  input.addEventListener('input', () => {
    const v = Number(input.value);
    out.textContent = fmt(v);
    onInput(v);
  });
  input.addEventListener('change', () => onCommit?.(Number(input.value)));
  return h('label', { class: 'mini' }, label, numberStepper(input, step), out);
}

/** Give a built control a tooltip. */
export function tipped<T extends HTMLElement>(tip: string, el: T): T {
  el.title = tip;
  return el;
}

/** Visible, keyboard-reachable increment buttons use the input's existing live/commit path. */
export function numberStepper(input: HTMLInputElement, step = Number(input.step) || 1): HTMLElement {
  const label = input.getAttribute('aria-label') ?? 'Value';
  const min = () => input.min === '' ? -Infinity : Number(input.min);
  const max = () => input.max === '' ? Infinity : Number(input.max);
  const buttons = [-1, 1].map((direction) => h('button', {
    class: 'btn step-button', type: 'button', 'aria-label': `${direction < 0 ? 'Decrease' : 'Increase'} ${label}`,
    title: `${direction < 0 ? 'Decrease' : 'Increase'} ${label} by ${step}`,
    onclick: () => {
      const next = incrementNumber(input.valueAsNumber, direction, step, min(), max());
      if (next === input.valueAsNumber) return;
      input.value = String(next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      sync();
    },
  }, direction < 0 ? '−' : '+'));
  const sync = () => { buttons[0]!.disabled = input.disabled || input.valueAsNumber <= min(); buttons[1]!.disabled = input.disabled || input.valueAsNumber >= max(); };
  input.addEventListener('input', sync); input.addEventListener('change', sync); sync();
  return h('span', { class: `number-stepper${input.type === 'range' ? ' range-stepper' : ''}`, role: 'group', 'aria-label': label + ' adjustment' }, buttons[0], input, buttons[1]);
}

export function seg<T extends string>(options: { id: T; label: string; icon?: IconName; hint?: string }[], value: T, onPick: (v: T) => void, label = ''): HTMLElement {
  const el = h('div', { class: 'seg', role: 'group', 'aria-label': label });
  for (const o of options) {
    el.append(h('button', { type: 'button', title: o.hint ?? o.label, 'aria-pressed': String(o.id === value), ...(o.icon ? { class: 'seg-icon' } : {}), onclick: () => onPick(o.id) }, o.icon ? icon(o.icon, 16) : null, o.label));
  }
  return el;
}

/** Make a segmented control icon-only: each button keeps its name as a tooltip and accessible name. */
export function compactSeg(el: HTMLElement): HTMLElement {
  el.classList.add('seg-compact');
  for (const b of el.querySelectorAll('button')) b.setAttribute('aria-label', b.textContent ?? '');
  return el;
}

export function confirmDialog(title: string, body: string, ok = 'OK'): Promise<boolean> {
  const modal = openModal<'cancel' | 'ok'>({ title, ariaLabel: title, content: body, actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: ok, primary: true }] });
  return modal.done.then((id) => id === 'ok');
}

/** Ask for one line of text in a dialog. Resolves null on cancel. */
export function askText(title: string, label: string, value: string, ok = 'OK', allowEmpty = false): Promise<string | null> {
  const input = h('input', { value, 'aria-label': label, required: !allowEmpty });
  // an empty field blocks Save (as the form's `required` did); Enter in the field saves
  const modal = openModal<'cancel' | 'ok'>({
    title, ariaLabel: title, content: h('label', { class: 'field' }, label, input), focus: input,
    actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: ok, primary: true, run: () => { if (!allowEmpty && input.value === '') { input.focus(); return false; } } }],
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); modal.buttons.ok.click(); } });
  input.select();
  return modal.done.then((id) => (id === 'ok' ? (allowEmpty ? input.value.trim() : input.value.trim() || value) : null));
}
