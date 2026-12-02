/*
 * How the desks move when you change desk. Ported from 2Dope's mode-switch motion
 * (docs/DRAW-ENTRY-MOTION): the canvas never scales, only transform and opacity animate, input ends
 * every animation at once, and reduced motion makes each step instant with the same end state.
 *
 * A desk switch rebuilds the whole screen, so what has to survive it lives here, in memory only:
 * where the desk rail's mark was, which desk you came from, and each page's view.
 */
import { clampZoom, HOME_VIEW, normalizeAngle, type CanvasView } from './canvasview';
import type { Stage } from '../doc/model';

export const GLIDE_MS = 180;
export const ARRIVE_MS = 420;
/** Tool buttons that fade in, at most (the rest are simply there). */
export const ARRIVE_MAX = 8;

export const easeOutCubic = (k: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);

export function reducedMotion(): boolean {
  try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

// ---- views --------------------------------------------------------------------------------

/**
 * Layout, Draw and Caption work on the same picture, so they share one view: zoom into a corner in
 * Draw and it is still there when you letter it. Script and Print frame things their own way.
 */
export function viewGroup(stage: Stage): string {
  return stage === 'layout' || stage === 'draw' || stage === 'caption' ? 'page' : stage;
}

const views = new Map<string, CanvasView>();
const viewKey = (pageId: string, stage: Stage) => `${pageId}|${viewGroup(stage)}`;

export function rememberView(pageId: string, stage: Stage, view: CanvasView): void {
  views.set(viewKey(pageId, stage), { ...view });
}

/** What this desk should open with: its remembered view, or the home view. */
export function recallView(pageId: string, stage: Stage): CanvasView {
  return { ...(views.get(viewKey(pageId, stage)) ?? HOME_VIEW) };
}

export function forgetViews(): void { views.clear(); }

/** One step between two views; the angle takes the short way round. */
export function lerpView(a: CanvasView, b: CanvasView, k: number): CanvasView {
  const turn = normalizeAngle(b.angle - a.angle);
  return {
    zoom: clampZoom(a.zoom + (b.zoom - a.zoom) * k),
    panX: a.panX + (b.panX - a.panX) * k,
    panY: a.panY + (b.panY - a.panY) * k,
    angle: normalizeAngle(a.angle + turn * k),
  };
}

const same = (a: CanvasView, b: CanvasView) =>
  a.zoom === b.zoom && a.panX === b.panX && a.panY === b.panY && normalizeAngle(a.angle - b.angle) === 0;

export interface Glide { cancel(): void; readonly running: boolean }

/**
 * Ease `view` from `from` to `to`, calling `request` after each step. The clock starts on the first
 * frame, because building a desk can take longer than the glide. `cancel()` lands on the end view.
 * With reduced motion, or nothing to move, it lands at once.
 */
export function glideView(view: CanvasView, from: CanvasView, to: CanvasView, request: () => void, opts: { ms?: number; reduce?: boolean } = {}): Glide {
  const land = () => { Object.assign(view, to); };
  if (opts.reduce ?? reducedMotion()) { land(); return { cancel() {}, running: false }; }
  if (same(from, to)) { land(); return { cancel() {}, running: false }; }
  const ms = opts.ms ?? GLIDE_MS;
  let id = 0;
  let t0 = -1;
  const g = {
    running: true,
    cancel() {
      if (!g.running) return;
      g.running = false;
      cancelAnimationFrame(id);
      land();
      request();
    },
  };
  Object.assign(view, from);
  const step = (now: number) => {
    if (!g.running) return;
    if (t0 < 0) t0 = now;
    const k = (now - t0) / ms;
    if (k >= 1) { g.running = false; land(); request(); return; }
    Object.assign(view, lerpView(from, to, easeOutCubic(k)));
    request();
    id = requestAnimationFrame(step);
  };
  id = requestAnimationFrame(step);
  return g;
}

// ---- which desk you came from -------------------------------------------------------------

let last: { book: string; stage: Stage; view: CanvasView; page: string } | null = null;

/** Called as a desk opens: what the previous desk was, if it was in the same book. */
export function cameFrom(book: string): { stage: Stage; view: CanvasView; page: string } | null {
  return last && last.book === book ? last : null;
}

/** Called as a desk closes. */
export function leaving(book: string, page: string, stage: Stage, view: CanvasView): void {
  last = { book, page, stage, view: { ...view } };
}

/** Leaving the book (Home) forgets the trail so the next desk opens plainly. */
export function clearTrail(): void { last = null; railIndex = null; }

// ---- the desk rail's mark ------------------------------------------------------------------

let railIndex: number | null = null;

/**
 * Put the rail's mark under the current desk. It starts where the last desk's mark was and slides
 * across (transform only); a resize re-places it without sliding. The rail must be in the document.
 */
export function placeRailMark(rail: HTMLElement, index: number, from: number | null = railIndex): () => void {
  railIndex = index;
  const buttons = [...rail.querySelectorAll<HTMLElement>(':scope > button')];
  const mark = document.createElement('i');
  mark.className = 'railmark';
  mark.setAttribute('aria-hidden', 'true');
  rail.append(mark);
  rail.classList.add('has-mark');
  const spot = (i: number) => {
    const b = buttons[i];
    return b ? { x: b.offsetLeft + 16, w: Math.max(8, b.offsetWidth - 32) } : { x: 0, w: 0 };
  };
  const put = (slide: boolean) => {
    const to = spot(index);
    mark.style.width = to.w + 'px';
    mark.classList.remove('slide');
    if (slide && from !== null && from !== index && !reducedMotion()) {
      mark.style.transform = `translateX(${spot(from).x}px)`;
      void mark.offsetWidth;
      mark.classList.add('slide');
    }
    mark.style.transform = `translateX(${to.x}px)`;
  };
  put(true);
  const ro = new ResizeObserver(() => put(false));
  ro.observe(rail);
  return () => ro.disconnect();
}

// ---- tools arrive --------------------------------------------------------------------------

/**
 * Fade the tool buttons in behind the desk change. The class goes on `screen`; any press, wheel or
 * key ends it at once, and it ends itself after ARRIVE_MS.
 */
export function arrive(screen: HTMLElement): () => void {
  if (reducedMotion()) return () => {};
  screen.classList.add('arrive');
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    screen.classList.remove('arrive');
    window.removeEventListener('pointerdown', end, true);
    window.removeEventListener('wheel', end, true);
    window.removeEventListener('keydown', end, true);
  };
  const timer = setTimeout(end, ARRIVE_MS);
  window.addEventListener('pointerdown', end, true);
  window.addEventListener('wheel', end, true);
  window.addEventListener('keydown', end, true);
  return end;
}
