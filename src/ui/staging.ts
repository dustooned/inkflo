import type { Beat } from '../doc/model';
import { h, numberStepper } from './dom';

const opened = new Set<string>();

/** Manual staging notes, sharing the selected panel's existing beat ownership. */
export function stagingSection(beat: Beat | undefined, change: (value: Beat['staging']) => void, key = beat?.id ?? ''): HTMLElement {
  const section = h('details', { class: 'sec', open: opened.has(key) }, h('summary', {}, 'Staging and acting'));
  section.addEventListener('toggle', () => { if (!section.isConnected) return; if (section.open) opened.add(key); else opened.delete(key); });
  const update = (mutate: (s: NonNullable<Beat['staging']>) => void) => {
    if (section.open) opened.add(key);
    const next = structuredClone(beat?.staging ?? {}); mutate(next); change(Object.keys(next).length ? next : undefined);
  };
  section.append(h('p', { class: 'note' }, 'Optional artist notes. Entry/exit marks use percentages within the panel bounds and appear in Comic review.'));
  for (const key of ['scene', 'acting'] as const) {
    const input = h('input', { 'aria-label': key === 'scene' ? 'Scene continuity note' : 'Acting note', maxlength: 200, value: beat?.staging?.[key] ?? '' });
    input.addEventListener('change', () => update((s) => { const v = input.value.trim(); if (v) s[key] = v; else delete s[key]; }));
    section.append(h('label', { class: 'field' }, key === 'scene' ? 'Scene / geography' : 'Acting / gesture', input));
  }
  const facing = h('select', { 'aria-label': 'Screen direction' }, ['', 'left', 'right', 'neutral'].map((v) => h('option', { value: v, selected: (beat?.staging?.facing ?? '') === v }, v || 'Unset')));
  facing.addEventListener('change', () => update((s) => { if (facing.value) s.facing = facing.value as 'left' | 'right' | 'neutral'; else delete s.facing; }));
  section.append(h('label', { class: 'field' }, 'Screen direction', facing));
  const crossing = h('input', { type: 'checkbox', checked: beat?.staging?.crossing });
  crossing.addEventListener('change', () => update((s) => { if (crossing.checked) s.crossing = true; else delete s.crossing; }));
  section.append(h('label', { class: 'mini' }, crossing, 'Intentional axis crossing'));
  for (const key of ['entry', 'exit'] as const) {
    const enabled = h('input', { type: 'checkbox', checked: !!beat?.staging?.[key] });
    enabled.addEventListener('change', () => update((s) => { if (enabled.checked) s[key] = { x: .5, y: .5 }; else delete s[key]; }));
    section.append(h('label', { class: 'mini' }, enabled, key === 'entry' ? 'Focal entry marker' : 'Focal exit marker'));
    const point = beat?.staging?.[key];
    if (point) for (const axis of ['x', 'y'] as const) {
      const input = h('input', { type: 'number', min: 0, max: 100, step: 1, value: Math.round(point[axis] * 100), 'aria-label': `${key} ${axis} percent` });
      input.addEventListener('change', () => { const v = input.valueAsNumber; if (Number.isFinite(v) && v >= 0 && v <= 100) update((s) => { s[key] = { ...point, [axis]: v / 100 }; }); });
      section.append(h('label', { class: 'field' }, `${key} ${axis.toUpperCase()} %`, numberStepper(input)));
    }
  }
  return section;
}
