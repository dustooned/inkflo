export const DRAW_QUICK_ACTIONS = [
  { id: 'ink', label: 'Brush' }, { id: 'pencil', label: 'Pencil' }, { id: 'eraser', label: 'Eraser' },
  { id: 'fill', label: 'Colour / fill' }, { id: 'layerpick', label: 'Pick layer on canvas' },
  { id: 'marquee', label: 'Rectangle marquee' }, { id: 'ellipse', label: 'Ellipse marquee' },
  { id: 'polygon', label: 'Polygon selection' }, { id: 'lasso', label: 'Freehand lasso' },
  { id: 'magnetic', label: 'Magnetic lasso' }, { id: 'wand', label: 'Magic wand (colour)' },
  { id: 'transform', label: 'Transform selected layer' }, { id: 'layers', label: 'Layers…' },
] as const;
export type DrawQuickAction = typeof DRAW_QUICK_ACTIONS[number]['id'];
export const DEFAULT_DRAW_QUICK_ACTIONS: DrawQuickAction[] = ['ink', 'pencil', 'eraser', 'marquee', 'transform'];
export function readDrawQuickActions(value: unknown): DrawQuickAction[] {
  if (!Array.isArray(value)) return [...DEFAULT_DRAW_QUICK_ACTIONS];
  return [...new Set(value.filter((id): id is DrawQuickAction => DRAW_QUICK_ACTIONS.some(action => action.id === id)))].slice(0, 8);
}
