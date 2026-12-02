/**
 * What is switched on that changes how the pen behaves, as short plain items for the strip in the
 * corner of the stage. Only non-default settings are listed, so an empty strip means "everything is
 * normal". Pure: the desk passes what it knows and maps each id back to the setting to turn off.
 */
import { GUIDES } from './composition';

export type OnStateId = 'layer' | 'lock' | 'clip' | 'symmetry' | 'ruler' | 'snap' | 'transparent' | 'finger';

export interface OnState {
  id: OnStateId;
  /** What the chip says. */
  text: string;
  /** What a tap does, for screen readers and tooltips. */
  label: string;
  /** The sentence shown after the tap. */
  done: string;
}

export interface OnStateInput {
  /** Name of the layer drawing is pinned to; null or absent when each stroke follows the panel under the pen. */
  pinnedLayer?: string | null;
  /** The layer being drawn on has Lock transparent pixels on. */
  lockAlpha?: boolean;
  /** The layer being drawn on is clipped to the layer below. */
  clipBelow?: boolean;
  symmetry?: string;
  ruler?: string;
  guide?: string;
  snapGuide?: boolean;
  /** The transparent colour is chosen: the brush erases. */
  transparentColour?: boolean;
  /** A finger draws (the default). False means only a pen or mouse does. */
  finger?: boolean;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function onStates(i: OnStateInput): OnState[] {
  const out: OnState[] = [];
  if (i.pinnedLayer) out.push({ id: 'layer', text: `Drawing on ${i.pinnedLayer}`, label: `Drawing on ${i.pinnedLayer}. Tap to follow the panel under the pen again.`, done: 'Each stroke follows the panel under the pen.' });
  if (i.lockAlpha) out.push({ id: 'lock', text: 'Transparent pixels locked', label: 'Transparent pixels are locked on this layer. Tap to unlock them.', done: 'Transparent pixels unlocked.' });
  if (i.clipBelow) out.push({ id: 'clip', text: 'Clipped to layer below', label: 'This layer is clipped to the layer below. Tap to unclip it.', done: 'Layer unclipped.' });
  if (i.symmetry && i.symmetry !== 'off') out.push({ id: 'symmetry', text: `Symmetry: ${i.symmetry}`, label: `Symmetry: ${i.symmetry}. Tap to turn it off.`, done: 'Symmetry off.' });
  if (i.ruler && i.ruler !== 'off') out.push({ id: 'ruler', text: `Ruler: ${i.ruler}`, label: `Ruler: ${i.ruler}. Tap to turn it off.`, done: 'Ruler off.' });
  if (i.snapGuide && i.guide && i.guide !== 'off') {
    const name = GUIDES.find((g) => g.id === i.guide)?.label ?? cap(i.guide);
    out.push({ id: 'snap', text: `Snapping to ${name.toLowerCase()}`, label: `Snapping to ${name.toLowerCase()}. Tap to stop snapping.`, done: 'Snapping off.' });
  }
  if (i.transparentColour) out.push({ id: 'transparent', text: 'Transparent colour', label: 'Transparent colour: the brush erases. Tap to paint with colour again.', done: 'Painting with colour again.' });
  if (i.finger === false) out.push({ id: 'finger', text: 'Finger does not draw', label: 'A finger does not draw. Tap to let a finger draw.', done: 'A finger draws again.' });
  return out;
}
