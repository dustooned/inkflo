/**
 * Motion templates and the motion plan: how long each panel is on screen and how the camera gets
 * there. Pure data with no target format, so every exporter reads the same plan.
 */
import type { TransitionId } from '../doc/model';

export type MotionTemplateId = 'guided' | 'rhythm' | 'quiet';

/** How one panel is shown, as multiples of the chosen timing. */
export interface ShotStyle {
  /** Times the chosen camera move length. */
  move: number;
  /** Times the chosen hold length. */
  hold: number;
  /** Jump to the panel instead of moving there. */
  cut?: boolean;
  /** Slow zoom in during the hold, as a share of the zoom (0.05 = 5%). */
  push?: number;
}

const PLAIN: ShotStyle = { move: 1, hold: 1 };

export interface MotionTemplate {
  id: MotionTemplateId;
  label: string;
  note: string;
  /** Times the chosen whole-page hold. */
  pageHold: number;
  shot: ShotStyle;
  /** Used instead of `shot` for a panel with this transition. */
  byTransition?: Partial<Record<TransitionId, ShotStyle>>;
}

export const MOTION_TEMPLATES: MotionTemplate[] = [
  { id: 'guided', label: 'Guided read', note: 'Shows the whole page, then moves panel to panel.', pageHold: 1, shot: PLAIN },
  {
    id: 'rhythm',
    label: 'Rhythm',
    note: 'Uses the transitions set in Layout → Rhythm. Panels without one play as in Guided read.',
    pageHold: 1,
    shot: PLAIN,
    byTransition: {
      moment: { move: 1, hold: 1.3 },
      action: { move: 0.4, hold: 0.8, push: 0.06 },
      scene: { move: 1, hold: 1.25, cut: true },
      aspect: { move: 2, hold: 1.25 },
      nonSequitur: { move: 1, hold: 1, cut: true },
    },
  },
  { id: 'quiet', label: 'Quiet', note: 'Longer holds, slow moves and a gentle zoom in.', pageHold: 1.5, shot: { move: 1.8, hold: 1.6, push: 0.05 } },
];

export const templateById = (id: MotionTemplateId | undefined): MotionTemplate => MOTION_TEMPLATES.find((t) => t.id === id) ?? MOTION_TEMPLATES[0]!;

export interface PlanOptions {
  fps: number;
  /** Seconds. */
  pageHold: number;
  panelHold: number;
  move: number;
  template?: MotionTemplateId;
}

export interface Shot {
  /** Panel index (reading order). */
  panel: number;
  /** Frame, from the start of the page, at which the camera is on the panel. */
  arrive: number;
  /** Frames the camera stays. */
  hold: number;
  cut: boolean;
  push: number;
}

export interface PagePlan {
  /** Frames the whole page shows before the first move. */
  pageHold: number;
  /** In reading order. Empty when the page is one panel (or none): the camera does not move. */
  shots: Shot[];
  length: number;
}

export function planPage(panels: { index: number; transition?: TransitionId }[], opt: PlanOptions): PagePlan {
  const template = templateById(opt.template);
  const frames = (s: number) => Math.max(1, Math.round(s * opt.fps));
  const pageHold = Math.round(opt.pageHold * template.pageHold * opt.fps);
  let t = Math.max(1, pageHold);
  if (panels.length <= 1) return { pageHold, shots: [], length: t + frames(opt.panelHold * template.shot.hold) };
  const shots = [...panels].sort((a, b) => a.index - b.index).map((p): Shot => {
    const style = (p.transition && template.byTransition?.[p.transition]) || template.shot;
    // a cut still takes one frame, so its key follows the one before it
    t += style.cut ? 1 : frames(opt.move * style.move);
    const shot = { panel: p.index, arrive: t, hold: frames(opt.panelHold * style.hold), cut: !!style.cut, push: style.push ?? 0 };
    t += shot.hold;
    return shot;
  });
  return { pageHold, shots, length: t };
}
