import { DEFAULT_DRAW_QUICK_ACTIONS, DRAW_QUICK_ACTIONS, type DrawQuickAction } from './drawcommands';
import { h } from './dom';
import { openModal } from './modal';
import { prefs, setPrefs } from './prefs';

export function customizeDrawQuickActions(): void {
  let selected: DrawQuickAction[] = [...prefs().drawQuickActions];
  const content = h('div', { class: 'quick-actions-editor' });
  function draw(): void {
    const all = [...selected, ...DRAW_QUICK_ACTIONS.map(action => action.id).filter(id => !selected.includes(id))];
    content.replaceChildren(h('p', { class: 'note' }, 'Choose up to eight built-in actions for your canvas right-click menu. Saved on this device.'),
      ...all.map(id => {
        const action = DRAW_QUICK_ACTIONS.find(action => action.id === id)!;
        const index = selected.indexOf(id);
        const check = h('input', { type: 'checkbox', checked: index >= 0, disabled: index < 0 && selected.length >= 8, 'aria-label': action.label });
        check.onchange = () => { selected = check.checked ? [...selected, id] : selected.filter(value => value !== id); draw(); };
        return h('div', { class: 'quick-action-row' }, h('label', {}, check, action.label), ...[-1, 1].map(direction => h('button', {
          class: 'btn', type: 'button', 'aria-label': `${direction < 0 ? 'Move up' : 'Move down'} ${action.label}`,
          disabled: index < 0 || index + direction < 0 || index + direction >= selected.length,
          onclick: () => { const next = [...selected]; [next[index], next[index + direction]] = [next[index + direction]!, next[index]!]; selected = next; draw(); },
        }, direction < 0 ? '↑' : '↓')));
      }),
      h('button', { class: 'btn', type: 'button', onclick: () => { selected = [...DEFAULT_DRAW_QUICK_ACTIONS]; draw(); } }, 'Restore defaults'));
  }
  draw();
  openModal({ title: 'Canvas quick actions', ariaLabel: 'Canvas quick actions', content,
    actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'save', label: 'Save', primary: true, run: () => { setPrefs({ drawQuickActions: selected }); } }] });
}
