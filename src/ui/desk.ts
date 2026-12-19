import type { Studio } from '../app/studio';
import { sheetOf, STAGES, type Book, type LayerType, type Page, type Pass, type PlacedImage, type Pt, type Stage } from '../doc/model';
import type { PageArt } from '../draw/residency';
import { derivePanels, type Panel } from '../geom/carve';
import { printOf } from '../geom/printkinds';
import { syncGroups } from '../geom/groups';
import { renderPage } from '../render/page';
import { arrive, cameFrom, glideView, leaving, placeRailMark, recallView, rememberView, viewGroup, type Glide } from './deskmotion';
import { anchorCanvasView, bearing, canvasGeometry, clampZoom, HOME_VIEW, MAX_ZOOM, midpoint, MIN_ZOOM, normalizeAngle } from './canvasview';
import { drawBackdrop } from './backdrop';
import { drawComposition } from './composition';
import { spreadButton } from './spread';
import { openReview } from './review';
import { openExport } from './exportdialog';
import { glyphEl, icon, iconFor } from './icons';
import { openManual } from './manual';
import { MARK_EVENT } from '../render/marks';
import { copyToClipboard, pasteFromSystem, readClipboard, takePasteNotes, type ClipPayload } from '../app/clipboard';
import { gesturePrefs } from '../app/gestureprefs';
import { keyCap, keyText, titleWithKey } from './keycap';
import { chooseInterface, interfaceName } from './interfacestyle';
import { cornerBubbles, type Corners } from './corners';
import { h, slider, toast } from './dom';
import { openModal } from './modal';
import { closePopover, displayButton, displayMenu, popover } from './popover';
import { clustersFor, type ChromeAction } from './chrome';
import { autoHideChrome, chromeActions } from './chromeview';
import { messageBar, type HintOptions } from './messagebar';
import { onStrip, type StripItem } from './onstrip';
import type { PinchGesture } from './transformbox';
import { isZoomKey } from './browserzoom';
import { cssVar, onPrefs, prefs, setPrefs, setToolPrefs, toolPrefs } from './prefs';
import { scriptDesk } from './desks/script';
import { layoutDesk } from './desks/layout';
import { drawDesk } from './desks/draw';
import { captionDesk } from './desks/caption';
import { printDesk } from './desks/print';
import { FONT_EVENT, textFontsReady } from '../render/fonts';

export interface ToolVariant {
  id: string;
  label: string;
  glyph: string;
  key?: string;
}

export interface Tool {
  id: string;
  label: string;
  glyph: string;
  key?: string;
  /** Tools in the same group sit together on the rail, with a divider between groups. */
  group?: string;
  /** When the rail is short, 'rare' tools move into More first and 'core' tools last. */
  keep?: 'rare' | 'core';
  /** Sub-tools (CSP-style flyout). The chosen one is `variant`. */
  variants?: ToolVariant[];
  variant?: string;
}

/** What a desk mode can use from the desk frame. */
export interface DeskCtx {
  studio: Studio;
  book: Book;
  page: Page;
  art: PageArt;
  /** Panels derived from the current cuts (cached until the cuts change). */
  panels(): Panel[];
  /** Redraw the page soon. */
  request(): void;
  /** Rebuild the rail, context bar and inspector. */
  chrome(): void;
  /** Refresh just the stage-corner strip of what is switched on (for a change made inside an open menu). */
  refreshStates(): void;
  openInspector(trigger?: HTMLElement): void;
  /** Page inches → CSS px on the stage, and back. */
  scale(): number;
  toPage(e: { clientX: number; clientY: number }): Pt;
  /** Express a screen-space direction in page axes. */
  toPageDirection(vector: Pt): Pt;
  /** Choose a tool's variant (remembered per device). */
  setVariant(toolId: string, variant: string): void;
  stage: HTMLElement;
  hint(text: string, options?: HintOptions): void;
}

/** One row of the canvas right-click menu, or a separator. */
export type MenuItem = { label: string; run: () => void; disabled?: boolean; checked?: boolean; key?: string; children?: MenuItem[] } | 'sep';

/** Selection-shape variants: the tool keeps its own icon (Select lines and Transform would otherwise look identical). */
const LASSO_SHAPES = new Set(['Rectangle', 'Ellipse', 'Freehand', 'Polygon', 'Magnetic']);

export interface DeskMode {
  /** Cancel an active canvas adjustment before Escape dismisses hints or the inspector. */
  cancelInteraction?(): boolean;
  id: Stage;
  tools: Tool[];
  tool: string;
  /** A full-pane desk (script) shows its own UI over the stage. */
  pane?(host: HTMLElement): void;
  ctx(host: HTMLElement): void;
  actions?: ChromeAction[];
  sidebar?: HTMLElement;
  /** Persistent canvas controls in Simple/Focus; the desk stays mounted across layout changes. */
  compactControls?: HTMLElement;
  resetOptions?: () => void;
  inspector(host: HTMLElement): void;
  cursor?(): string;
  down?(p: Pt, e: PointerEvent): void;
  move?(p: Pt, e: PointerEvent): void;
  up?(p: Pt, e: PointerEvent): void;
  modifierTouch?(active: boolean): void;
  /** Two fingers on the canvas. Return true when the tool used the gesture (a transform box), so the view stays put; null ends it. */
  pinchTransform?(g: PinchGesture | null): boolean;
  /** The tool was just chosen (rail, key or menu). */
  toolSelected?(id: string): void;
  /** What is switched on here that changes how the pen behaves (the stage-corner strip). Empty when all is normal. */
  states?(): StripItem[];
  hover?(p: Pt | null): void;
  overlay?(g: CanvasRenderingContext2D, s: number): void;
  live?(): Partial<Record<Pass, HTMLCanvasElement>>;
  placement?(): { id: string; image: PlacedImage } | undefined;
  viewBleed?(): boolean;
  layoutPreview?(): { page: Page; panels: Panel[] } | undefined;
  types?(): Partial<Record<LayerType, boolean>>;
  skipBalloon?(): string | undefined;
  key?(e: KeyboardEvent): boolean;
  /** Right-click on the canvas: this desk's actions for the point under the pointer. */
  contextMenu?(p: Pt): MenuItem[];
  /** What Copy takes from this desk right now (a selection), or null. */
  copy?(): ClipPayload | null;
  /** Paste here, centred at `at` (page inches). False when this desk can't take that kind. */
  paste?(clip: ClipPayload, at: Pt): boolean;
  dispose?(): void;
}

/** The chosen variant of a tool (or its first). */
export function variantOf(mode: Pick<DeskMode, 'tools'>, toolId: string): string {
  const t = mode.tools.find((x) => x.id === toolId);
  return t?.variant ?? t?.variants?.[0]?.id ?? '';
}

export const DESK_META: Record<Stage, { label: string; glyph: string; note: string }> = {
  script: { label: 'Script', glyph: '✎', note: 'writing' },
  layout: { label: 'Layout', glyph: '▦', note: 'panels' },
  draw: { label: 'Draw', glyph: '✒', note: 'pencil · ink · colour' },
  caption: { label: 'Caption', glyph: '❝', note: 'balloons' },
  print: { label: 'Print', glyph: '⎙', note: 'preflight' },
};

const MODES: Record<Stage, (ctx: DeskCtx) => DeskMode> = {
  script: scriptDesk,
  layout: layoutDesk,
  draw: drawDesk,
  caption: captionDesk,
  print: printDesk,
};

const STATE_LABEL = ['to do', 'in progress', 'done'];

export async function renderDesk(root: HTMLElement, studio: Studio, bookId: string, pageId: string, stage: Stage, go: (hash: string) => void): Promise<() => void> {
  const book = await studio.openBook(bookId);
  const page = book.pages.find((p) => p.id === pageId) ?? book.pages[0]!;
  if (page.id !== pageId) {
    go(`#desk/${book.id}/${page.id}/${stage}`);
    return () => {};
  }
  const art = await studio.focus(page);
  await textFontsReady(page.texts);
  const composition = stage === 'layout' || stage === 'draw' || stage === 'caption';
  await studio.residency.pin(art);
  studio.setLast(page, stage);
  // long sessions: pages drawn on earlier give up their undo so their memory can be freed
  const freed = studio.trimDrawn(page.id);
  if (freed.length) toast(`Freed memory: undo for ${freed.map((a) => a.label).join(', ')} is no longer available. Your art is saved.`, 4000);
  if (page.state[stage] === 0) studio.markStage(page, stage, 1);

  // ---- view state
  // each page keeps its view across desks (Layout, Draw and Caption share one); see deskmotion.ts
  const view = recallView(page.id, stage);
  const trail = cameFrom(book.id);
  let glide: Glide | null = null;
  const stageEl = h('div', { class: 'stagearea', role: 'main', tabindex: '-1', 'aria-label': `${DESK_META[stage].label} desk` });
  const canvas = h('canvas', { class: 'view', role: 'img', 'aria-label': `Page ${studio.pageNumber(page)}${page.alt?.trim() ? `: ${page.alt.trim()}` : ''}` });
  stageEl.append(canvas);
  let panelsKey = '';
  let panelsCache: Panel[] = [];
  let stageRect = stageEl.getBoundingClientRect();
  const pageSize = () => ({ width: page.widthIn, height: page.heightIn });
  // Minimal's corner bubbles sit over the board: the fitted page keeps clear of them
  const fitMargin = () => (prefs().layout === 'minimal' && (stage === 'draw' || stage === 'caption') ? 160 : 56);
  const geom = () => canvasGeometry(stageRect, pageSize(), view, fitMargin());
  const local = (p: Pt): Pt => ({ x: p.x - stageRect.left, y: p.y - stageRect.top });
  function changeView(position: Pt, anchor: Pt, zoom: number, angle: number): void {
    view.zoom = clampZoom(zoom);
    view.angle = normalizeAngle(angle);
    anchorCanvasView(stageRect, pageSize(), view, anchor, position, fitMargin());
    ctx.request();
  }
  function resetView(): void {
    Object.assign(view, HOME_VIEW);
    ctx.request();
  }

  const message = messageBar();
  const strip = onStrip((text) => { message.hint(text, { timeout: 2200 }); chrome(); ctx.request(); });
  stageEl.append(strip.el);
  let raf = 0;
  /** Where the pointer last was on the page: keyboard pastes land there. */
  let lastPointer: Pt | null = null;
  let fullFrame = true;
  let pageCache: HTMLCanvasElement | null = null;
  const ctx: DeskCtx = {
    studio,
    hint: message.hint,
    book,
    page,
    art,
    panels: () => {
      const key = JSON.stringify([page.cuts, page.layout, page.widthIn, page.heightIn]);
      if (key !== panelsKey) {
        panelsKey = key;
        panelsCache = derivePanels(page);
        // every panel gets its layer group; not an undo step (empty groups only)
        if (syncGroups(page, panelsCache)) studio.saver.markDirty();
      }
      return panelsCache;
    },
    request: () => {
      fullFrame = true;
      if (!raf) raf = requestAnimationFrame(draw);
    },
    chrome: () => chrome(),
    refreshStates: () => strip.update(mode.states?.() ?? []),
    openInspector: (trigger) => { if (!screen.classList.contains('insp-open')) toggleInspector(trigger); },
    scale: () => geom().s,
    toPage: (e) => geom().toPage(local({ x: e.clientX, y: e.clientY })),
    toPageDirection: (vector) => {
      const { cos, sin } = geom();
      return { x: cos * vector.x + sin * vector.y, y: -sin * vector.x + cos * vector.y };
    },
    setVariant: (toolId, v) => {
      const t = mode.tools.find((x) => x.id === toolId);
      if (!t) return;
      t.variant = v;
      setToolPrefs(stage, { variants: { ...toolPrefs(stage).variants, [toolId]: v } });
      chrome();
      ctx.request();
    },
    stage: stageEl,
  };
  const mode = MODES[stage](ctx);
  // remembered variants
  for (const t of mode.tools) {
    const v = toolPrefs(stage).variants?.[t.id];
    if (t.variants?.some((x) => x.id === v)) t.variant = v;
    else if (t.variants && !t.variant) t.variant = t.variants[0]!.id;
  }

  // theme colours for the canvas, re-read when the theme changes
  let colors = readColors();
  // A separate plane lets transparent gutters reveal the board.
  const paper = document.createElement('canvas');
  function readColors() {
    return { board: cssVar('--board'), grid: cssVar('--board-grid'), vignetteColor: cssVar('--board-vignette'), shadow: cssVar('--page-shadow') };
  }

  /** Pointer hover only changes overlays: those frames reuse the last rendered page. */
  function requestOverlay(): void {
    if (!raf) raf = requestAnimationFrame(draw);
  }

  function draw(): void {
    raf = 0;
    const full = fullFrame;
    fullFrame = false;
    stageRect = stageEl.getBoundingClientRect();
    const r = stageRect;
    const { s, ox, oy, cos, sin } = geom();
    const pageTransform = (target: CanvasRenderingContext2D) => target.setTransform(dpr * cos, dpr * sin, -dpr * sin, dpr * cos, ox * dpr, oy * dpr);
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width * dpr));
    const hgt = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== hgt) {
      canvas.width = w;
      canvas.height = hgt;
      canvas.style.width = `${r.width}px`;
      canvas.style.height = `${r.height}px`;
    }
    const g = canvas.getContext('2d')!;
    // a hover frame: put back the page as last rendered and redraw only what lies on top
    if (!full && pageCache && pageCache.width === w && pageCache.height === hgt) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(pageCache, 0, 0);
      pageTransform(g);
      mode.overlay?.(g, s);
      stageEl.dataset.cursor = mode.cursor?.() ?? '';
      return;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const p = prefs();
    // fast resampling while a gesture runs; a gesture's end requests one sharp frame
    const gesture = primaryPointer !== null || pinch !== null || panning !== null;
    const layout = mode.layoutPreview?.();
    const shownPage = layout?.page ?? page;
    const transparent = shownPage.layout?.gutterPaper === null;
    drawBackdrop(g, { width: r.width, height: r.height, ox, oy, s, pageW: page.widthIn, pageH: page.heightIn, angle: view.angle, transparent }, { ...colors, kind: p.backdrop, strength: p.gridOpacity, brightness: p.boardBrightness, vignette: p.vignette });
    const pageG = transparent ? paper.getContext('2d')! : g;
    if (transparent) {
      if (paper.width !== w || paper.height !== hgt) { paper.width = w; paper.height = hgt; }
      pageG.resetTransform(); pageG.clearRect(0, 0, w, hgt);
    }
    pageTransform(pageG);
    renderPage(pageG, shownPage, art, { scale: s, smoothing: gesture ? 'low' : 'high', bleed: mode.viewBleed?.() ? printOf(book, shownPage).bleed : 0, types: mode.types?.(), live: mode.live?.(), placement: mode.placement?.(), panels: layout?.panels ?? ctx.panels(), skipBalloon: mode.skipBalloon?.(), sheet: sheetOf(book) });
    if (transparent) {
      g.resetTransform(); g.drawImage(paper, 0, 0);
      pageTransform(g);
    }
    if (composition) drawComposition(g, p.guide, page.widthIn, page.heightIn, s);
    // keep the settled page for hover frames (not mid-gesture: hover does not happen then)
    if (!gesture) {
      if (!pageCache) pageCache = document.createElement('canvas');
      if (pageCache.width !== w || pageCache.height !== hgt) { pageCache.width = w; pageCache.height = hgt; }
      const c = pageCache.getContext('2d')!;
      c.globalCompositeOperation = 'copy';
      c.drawImage(canvas, 0, 0);
      c.globalCompositeOperation = 'source-over';
      pageTransform(g);
    } else if (pageCache) pageCache.width = 0;
    mode.overlay?.(g, s);
    stageEl.dataset.cursor = mode.cursor?.() ?? '';
    const viewText = Math.round(view.zoom * 100) + '% · ' + Math.round(view.angle) + '°';
    for (const status of viewReadouts) if (status.textContent !== viewText) { status.textContent = viewText; status.setAttribute('aria-label', `${viewText} canvas view`); }
  }

  // ---- input
  let panning: { x: number; y: number; px: number; py: number } | null = null;
  let spaceDown = false;
  let primaryPointer: number | null = null;
  let modifierPointer: number | null = null;
  let boardTouch: { x: number; y: number; px: number; py: number } | null = null;
  let finger: { first: PointerEvent; last: PointerEvent; started: boolean } | null = null;
  let pinch: { id: number; a: Pt; b: Pt; startA: Pt; startB: Pt; distance: number; zoom: number; angle: number; bearing: number; anchor: Pt; at: number; moved: boolean; third?: number } | null = null;
  // capture can fail for a pointer the browser no longer tracks; drawing still works without it
  const capture = (id: number) => {
    try {
      stageEl.setPointerCapture(id);
    } catch {
      // ignore
    }
  };
  // Touch: hold one finger still to open the canvas menu (the right-click of a tablet). The
  // gesture stays alive: moving on closes the menu and the swipe carries on (a slow knife cut);
  // lifting without moving keeps the menu and the press does nothing else.
  let longPress: { id: number; x: number; y: number; timer: number; opened: boolean } | null = null;
  const cancelLongPress = () => {
    if (longPress) clearTimeout(longPress.timer);
    longPress = null;
  };
  const startLongPress = (e: PointerEvent) => {
    cancelLongPress();
    const id = e.pointerId, x = e.clientX, y = e.clientY;
    const press = { id, x, y, opened: false, timer: 0 };
    press.timer = window.setTimeout(() => {
      if (longPress !== press || primaryPointer !== id || pinch || finger?.started) return;
      press.opened = true;
      navigator.vibrate?.(12);
      openCanvasMenu(ctx.toPage({ clientX: x, clientY: y } as PointerEvent), x, y);
    }, 550);
    longPress = press;
  };
  stageEl.addEventListener('pointerdown', (e) => {
    if (mode.pane) return;
    stageRect = stageEl.getBoundingClientRect();
    if (primaryPointer !== null) {
      cancelLongPress();
      if (pinch && e.pointerType === 'touch') {
        if (pinch.third === undefined) { pinch.third = e.pointerId; capture(e.pointerId); }
        e.preventDefault(); return;
      }
      if ((boardTouch || finger) && !pinch && e.pointerType === 'touch') {
        const a = finger ? { x: finger.last.clientX, y: finger.last.clientY } : { x: boardTouch!.x + view.panX - boardTouch!.px, y: boardTouch!.y + view.panY - boardTouch!.py };
        if (finger?.started) mode.up?.(ctx.toPage(finger.last), new PointerEvent('pointercancel', { pointerType: 'touch' }));
        finger = null;
        const b = { x: e.clientX, y: e.clientY };
        const anchor = geom().toPage(local(midpoint(a, b)));
        pinch = {
          id: e.pointerId, a, b, startA: a, startB: b, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
          zoom: view.zoom, angle: view.angle, bearing: bearing(a, b), anchor, at: performance.now(), moved: false,
        };
        mode.hover?.(null);
        e.preventDefault(); capture(e.pointerId); return;
      }
      if (mode.modifierTouch && !panning && e.pointerType === 'touch' && modifierPointer === null) {
        e.preventDefault();
        modifierPointer = e.pointerId;
        capture(e.pointerId);
        mode.modifierTouch(true);
      }
      return;
    }
    closePopover();
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      primaryPointer = e.pointerId;
      panning = { x: e.clientX, y: e.clientY, px: view.panX, py: view.panY };
      capture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    primaryPointer = e.pointerId;
    e.preventDefault();
    capture(e.pointerId);
    const p = ctx.toPage(e);
    const offPage = p.x < 0 || p.y < 0 || p.x > page.widthIn || p.y > page.heightIn;
    // Lasso outlines and transform handles can extend outside the page. These tools edit existing art.
    const selectingArt = stage === 'draw' && (mode.tool === 'selection' || mode.tool === 'pixels' || mode.tool === 'select');
    const offPageTool = stage === 'layout' && (mode.tool === 'knife' || mode.tool === 'place' || mode.tool === 'select');
    if (e.pointerType === 'touch' && !selectingArt && ((stage === 'draw' && !prefs().fingerDrawing) || (offPage && !offPageTool))) {
      boardTouch = { x: e.clientX, y: e.clientY, px: view.panX, py: view.panY };
    } else if (e.pointerType === 'touch') finger = { first: e, last: e, started: false };
    else mode.down?.(p, e);
    if (e.pointerType === 'touch') startLongPress(e);
    ctx.request();
  });
  // Right-click (or a two-finger long press reported as contextmenu): practical actions here.
  stageEl.addEventListener('contextmenu', (e) => {
    if (mode.pane) return;
    e.preventDefault();
    if (primaryPointer !== null) return;
    stageRect = stageEl.getBoundingClientRect();
    openCanvasMenu(ctx.toPage(e), e.clientX, e.clientY);
  });
  stageEl.addEventListener('pointermove', (e) => {
    if (!mode.pane) lastPointer = ctx.toPage(e);
    if (longPress && e.pointerId === longPress.id && Math.hypot(e.clientX - longPress.x, e.clientY - longPress.y) > 10) {
      if (longPress.opened) closePopover();
      cancelLongPress();
    }
    if (pinch && (e.pointerId === primaryPointer || e.pointerId === pinch.id)) {
      const which = e.pointerId === primaryPointer ? 'a' : 'b';
      pinch[which] = { x: e.clientX, y: e.clientY };
      const { a, b, startA, startB, distance, zoom, angle, anchor } = pinch;
      pinch.moved ||= Math.max(Math.hypot(a.x - startA.x, a.y - startA.y), Math.hypot(b.x - startB.x, b.y - startB.y)) > 4;
      if (pinch.moved) {
        const separation = Math.hypot(a.x - b.x, a.y - b.y);
        const turn = separation > 8 ? bearing(a, b) - pinch.bearing : view.angle - angle;
        const twist = separation > 8 ? normalizeAngle(turn) * Math.PI / 180 : 0; // the desk works in degrees, tools in radians
        const used = mode.pinchTransform?.({ anchor, to: geom().toPage(local(midpoint(a, b))), scale: separation / distance, turn: twist });
        if (!used) changeView(local(midpoint(a, b)), anchor, zoom * separation / distance, angle + turn);
      }
      return;
    }
    if (primaryPointer !== null && e.pointerId !== primaryPointer) return;
    if (finger && e.pointerId === primaryPointer) {
      finger.last = e;
      if (!finger.started) {
        if (Math.hypot(e.clientX - finger.first.clientX, e.clientY - finger.first.clientY) < 3) return;
        finger.started = true;
        mode.down?.(ctx.toPage(finger.first), finger.first);
      }
    }
    if (panning) {
      view.panX = panning.px + e.clientX - panning.x;
      view.panY = panning.py + e.clientY - panning.y;
      ctx.request();
      return;
    }
    if (boardTouch && e.pointerId === primaryPointer) {
      view.panX = boardTouch.px + e.clientX - boardTouch.x;
      view.panY = boardTouch.py + e.clientY - boardTouch.y;
      ctx.request(); return;
    }
    const p = ctx.toPage(e);
    if (e.pointerId === primaryPointer && ((e.buttons & 1) || e.pointerType === 'touch')) {
      // coalesced events give the pen's full rate
      const events = e.getCoalescedEvents?.() ?? [e];
      for (const ev of events.length ? events : [e]) mode.move?.(ctx.toPage(ev), ev);
    } else {
      // hover changes only overlays (cursor, previews); a mode that changes more requests a full frame
      mode.hover?.(p);
      requestOverlay();
      return;
    }
    ctx.request();
  });
  const end = (e: PointerEvent) => {
    ctx.request(); // the frame after a gesture is drawn sharp again
    if (longPress?.id === e.pointerId) {
      const opened = longPress.opened;
      cancelLongPress();
      if (opened) {
        // the press became the menu: it neither taps nor draws
        primaryPointer = null;
        finger = null;
        boardTouch = null;
        return;
      }
    }
    if (pinch && e.pointerId === pinch.third) return;
    if (pinch && (e.pointerId === primaryPointer || e.pointerId === pinch.id)) {
      if (!pinch.moved && e.type === 'pointerup' && performance.now() - pinch.at < 300) {
        if (pinch.third === undefined) { if (gesturePrefs.get('touch.undo')?.enabled) studio.undo(); }
        else if (gesturePrefs.get('touch.redo')?.enabled) studio.redo();
      }
      const remaining = e.pointerId === primaryPointer ? pinch.b : pinch.a;
      if (e.pointerId === primaryPointer) primaryPointer = pinch.id;
      boardTouch = { x: remaining.x, y: remaining.y, px: view.panX, py: view.panY };
      mode.pinchTransform?.(null);
      pinch = null;
      return;
    }
    if (e.pointerId === modifierPointer) {
      modifierPointer = null;
      mode.modifierTouch?.(false);
      return;
    }
    if (e.pointerId !== primaryPointer) return;
    primaryPointer = null;
    const touch = finger;
    finger = null;
    if (boardTouch) { boardTouch = null; return; }
    if (panning) {
      panning = null;
      return;
    }
    if (touch && !touch.started && e.type === 'pointerup') mode.down?.(ctx.toPage(touch.first), touch.first);
    if (!touch || touch.started || e.type === 'pointerup') mode.up?.(ctx.toPage(e), e);
    if (modifierPointer !== null) {
      modifierPointer = null;
      mode.modifierTouch?.(false);
    }
    ctx.request();
  };
  stageEl.addEventListener('pointerup', end);
  stageEl.addEventListener('pointercancel', end);
  stageEl.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId === primaryPointer || e.pointerId === modifierPointer || e.pointerId === pinch?.id) end(new PointerEvent('pointercancel', { pointerId: e.pointerId, pointerType: e.pointerType, clientX: e.clientX, clientY: e.clientY }));
  });
  stageEl.addEventListener('pointerleave', () => {
    mode.hover?.(null);
    ctx.request();
  });
  stageEl.addEventListener(
    'wheel',
    (e) => {
      if (mode.pane) return;
      e.preventDefault();
      if (primaryPointer !== null) return;
      const position = local({ x: e.clientX, y: e.clientY });
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? stageRect.height : 1;
      const dx = e.deltaX * unit, dy = e.deltaY * unit;
      if (e.altKey) changeView(position, geom().toPage(position), view.zoom, view.angle + (dy || dx) * 0.12);
      else if (e.ctrlKey || e.metaKey) changeView(position, geom().toPage(position), view.zoom * Math.exp(-dy * 0.0025), view.angle);
      else {
        view.panX -= dx;
        view.panY -= dy;
        ctx.request();
      }
    },
    { passive: false },
  );

  // ---- tool rail: groups, flyouts, customization
  const toolRail = h('nav', { class: 'rail', 'aria-label': 'Tools' });
  // a fade at the end that still has tools, when the rail is taller than the screen
  const railEdges = () => {
    const more = toolRail.scrollHeight - toolRail.clientHeight;
    toolRail.classList.toggle('more-below', more > 1 && toolRail.scrollTop < more - 1);
    toolRail.classList.toggle('more-above', more > 1 && toolRail.scrollTop > 1);
  };
  toolRail.addEventListener('scroll', railEdges, { passive: true });
  let lastRailHeight = 0;
  new ResizeObserver(() => {
    railEdges();
    // a different height: lay the rail out again so More holds exactly what doesn't fit
    if (Math.abs(toolRail.clientHeight - lastRailHeight) > 1) { lastRailHeight = toolRail.clientHeight; setTimeout(() => renderRail(), 0); }
  }).observe(toolRail);
  new MutationObserver(() => setTimeout(railEdges, 0)).observe(toolRail, { childList: true });
  const ctxBar = h('div', { class: 'ctx', role: 'toolbar', 'aria-label': 'Tool settings' });
  // One-row tool bar: a vertical wheel scrolls it sideways, and a fade marks the side with more.
  const ctxEdges = () => {
    const more = ctxBar.scrollWidth - ctxBar.clientWidth;
    ctxBar.classList.toggle('more-end', more > 1 && ctxBar.scrollLeft < more - 1);
    ctxBar.classList.toggle('more-start', more > 1 && ctxBar.scrollLeft > 1);
  };
  ctxBar.addEventListener('scroll', ctxEdges, { passive: true });
  ctxBar.addEventListener('wheel', (e) => {
    if (ctxBar.scrollWidth <= ctxBar.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    ctxBar.scrollLeft += e.deltaY;
    e.preventDefault();
  }, { passive: false });
  // Settings that don't fit go into More ▾ (last ones first), so nothing hides off-screen on iPad.
  let ctxOverflow: Element[] = [];
  const ctxMoreBox = h('div', { class: 'ctx-more', role: 'group', 'aria-label': 'More tool settings' });
  const ctxMore = h('button', { class: 'btn ctx-more-btn', type: 'button', 'aria-haspopup': 'true', title: 'More settings for this tool' }, 'More ▾');
  ctxMore.addEventListener('click', () => { popover(ctxMore, ctxMoreBox, 'below', 'More tool settings'); });
  let fitting = false;
  function fitCtx(): void {
    if (fitting) return;
    fitting = true;
    try {
      ctxMore.remove();
      for (const el of ctxOverflow) ctxBar.append(el);
      ctxOverflow = [];
      if (!ctxBar.clientWidth || ctxBar.scrollWidth <= ctxBar.clientWidth + 1) { ctxMoreBox.replaceChildren(); return; }
      ctxBar.append(ctxMore);
      while (ctxBar.scrollWidth > ctxBar.clientWidth + 1) {
        const items = [...ctxBar.children].filter((el) => el !== ctxMore && !el.classList.contains('ctx-name'));
        // on a phone even one wide setting (the balloon kinds) can't fit: then it goes in More ▾ too
        if (!items.length) break;
        const last = items.filter(el => !el.hasAttribute('data-keep-context')).at(-1) ?? items[items.length - 1]!;
        ctxOverflow.unshift(last);
        last.remove();
      }
      ctxMoreBox.replaceChildren(...ctxOverflow);
    } finally { fitting = false; ctxEdges(); }
  }
  let lastCtxWidth = 0;
  new ResizeObserver(() => {
    ctxEdges();
    if (Math.abs(ctxBar.clientWidth - lastCtxWidth) > 1) { lastCtxWidth = ctxBar.clientWidth; setTimeout(fitCtx, 0); }
  }).observe(ctxBar);
  new MutationObserver(() => requestAnimationFrame(ctxEdges)).observe(ctxBar, { childList: true });
  const insp = h('aside', { class: 'insp', 'aria-label': 'Inspector' });
  const paneHost = h('div', { class: 'pane' });

  /** Tools in the user's order, without hidden ones (the active tool always shows). */
  function railTools() {
    const tp = toolPrefs(stage);
    const order = tp.order ?? [];
    const rank = (id: string) => {
      const i = order.indexOf(id);
      return i < 0 ? 1000 + mode.tools.findIndex((t) => t.id === id) : i;
    };
    return [...mode.tools].sort((a, b) => rank(a.id) - rank(b.id)).filter((t) => t.id === mode.tool || !(tp.hidden ?? []).includes(t.id));
  }

  const CLIP_NAMES: Record<ClipPayload['kind'], string> = { pixels: 'pixels', image: 'image', strokes: 'lines', balloons: 'lettering', text: 'text' };
  function pastePoint(): Pt {
    const p = lastPointer;
    return p && p.x >= 0 && p.y >= 0 && p.x <= page.widthIn && p.y <= page.heightIn ? p : { x: page.widthIn / 2, y: page.heightIn / 2 };
  }
  async function copyNow(): Promise<boolean> {
    const clip = mode.copy?.();
    if (!clip) {
      ctx.hint(stage === 'caption' ? 'Select a balloon to copy.' : stage === 'draw' ? 'Select pixels (Transform), lines (Select lines) or an image (Position image) to copy.' : 'Nothing to copy here. Copy from Draw or Caption.', { timeout: 3500 });
      return false;
    }
    const where = await copyToClipboard(clip);
    ctx.hint('Copied ' + CLIP_NAMES[clip.kind] + (where === 'system' ? '. Paste it on any page, in another book, or in another app.' : '. Paste it on any page or in another book.'), { timeout: 3000 });
    return true;
  }
  function pasteNow(clip: ClipPayload | null, at: Pt): void {
    if (!clip) { ctx.hint('The clipboard is empty.', { timeout: 2500 }); return; }
    if (mode.paste?.(clip, at)) {
      ctx.request();
      const notes = takePasteNotes();
      if (notes.length) ctx.hint('From 2Dope: ' + notes.join(' '), { tone: 'warn', timeout: 9000 });
      return;
    }
    const where = clip.kind === 'balloons' || clip.kind === 'text' ? 'Caption' : 'Draw';
    ctx.hint('Paste ' + CLIP_NAMES[clip.kind] + ' in the ' + where + ' desk.', { tone: 'warn', timeout: 3500 });
  }
  const typingIn = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  const onCopy = (e: ClipboardEvent) => {
    if (typingIn(e.target) || document.querySelector('dialog[open]') || mode.pane) return;
    const clip = mode.copy?.();
    if (!clip) return;
    e.preventDefault();
    void copyNow();
  };
  const onPaste = (e: ClipboardEvent) => {
    if (typingIn(e.target) || document.querySelector('dialog[open]') || mode.pane) return;
    e.preventDefault();
    const text = e.clipboardData?.getData('text/plain') ?? null;
    const files = [...(e.clipboardData?.files ?? [])];
    const at = pastePoint();
    void readClipboard(text, files).then((clip) => pasteNow(clip, at));
  };
  window.addEventListener('copy', onCopy);
  const onMarks = () => ctx.request();
  window.addEventListener(MARK_EVENT, onMarks);
  window.addEventListener('paste', onPaste);

  function openCanvasMenu(p: Pt, x: number, y: number): void {
    const viewItems: MenuItem[] = [
      { label: 'Fit page', key: keyText('key.fit'), run: resetView },
      { label: 'Reset rotation', disabled: !view.angle, run: () => { view.angle = 0; ctx.request(); } },
      { label: prefs().layout === 'focus' ? 'Studio layout' : 'Focus layout', key: keyText('key.layout'), run: () => toggleLayout() },
      'sep',
      ...(stage === 'layout' || stage === 'caption' ? [{ label: 'Export for drawing…', run: () => openExport(studio, 'apps', { page: idx + 1 }) }] : []),
      { label: 'Export…', run: () => openExport(studio, stage === 'print' ? 'print' : 'files') },
      { label: 'Open the manual', run: () => openManual(stage) },
    ];
    const items: MenuItem[] = [
      ...(mode.contextMenu?.(p) ?? []),
      'sep',
      ...(mode.copy ? [{ label: 'Copy', key: keyText('key.copy'), run: () => void copyNow() }] : []),
      ...(mode.paste ? [{ label: 'Paste here', key: keyText('key.paste'), run: () => void pasteFromSystem().then((clip) => pasteNow(clip, p)) }] : []),
      'sep',
      { label: 'Undo', key: keyText('key.undo'), disabled: !studio.history.canUndo, run: () => studio.undo() },
      { label: 'Redo', key: keyText('key.redo', 'key.redo.alt'), disabled: !studio.history.canRedo, run: () => studio.redo() },
      'sep',
      ...(stage === 'draw' ? [{ label: 'View and export…', children: viewItems, run: () => {} }] : viewItems),
    ];
    showCanvasMenu(items, 'Canvas actions', x, y);
    function showCanvasMenu(items: MenuItem[], label: string, left: number, top: number): void {
      // no leading, trailing or doubled separators
      const rows = items.filter((it, i, all) => it !== 'sep' || (i > 0 && all[i - 1] !== 'sep' && i < all.length - 1));
      const anchor = h('span', { class: 'caption-menu-anchor', style: `left:${left}px;top:${top}px` });
      screen.append(anchor);
      let close = () => {};
      const menu = h('div', { class: 'chrome-menu canvas-menu', role: 'menu', 'aria-label': label },
        rows.map((it) => it === 'sep' ? h('div', { class: 'sep', role: 'separator' }) : h('button', {
          class: 'item', type: 'button', role: it.checked === undefined ? 'menuitem' : 'menuitemcheckbox',
          'aria-checked': it.checked === undefined ? null : String(it.checked), disabled: !!it.disabled,
          'aria-haspopup': it.children ? 'menu' : null,
          onclick: e => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); close();
            if (it.children) showCanvasMenu([{ label: 'Back to canvas actions', run: () => openCanvasMenu(p, x, y) }, 'sep', ...it.children], it.label, r.right, r.top);
            else it.run();
            ctx.request();
          },
        }, h('span', { 'aria-hidden': 'true' }), it.label, it.children ? h('span', { 'aria-hidden': 'true' }, '›') : it.key ? h('kbd', {}, it.key) : null)));
      close = popover(anchor, menu, 'below', label, () => anchor.remove());
      menu.addEventListener('keydown', e => {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        const buttons = [...menu.querySelectorAll<HTMLButtonElement>('button:not([disabled])')];
        if (!buttons.length) return;
        e.preventDefault(); e.stopPropagation();
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next]!.focus();
      });
      menu.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true });
    }
  }

  function selectTool(id: string): void {
    mode.tool = id;
    mode.toolSelected?.(id);
    chrome();
    ctx.request();
  }

  function flyout(t: Tool, anchor: HTMLElement): void {
    const compact = prefs().layout === 'focus' || (prefs().layout === 'simple' && stage === 'draw');
    // the heading sits outside role="menu": a menu may hold only its items
    popover(anchor, h('div', {},
      h('h4', {}, t.label, compact && t.key ? h('kbd', { class: 'flyout-key' }, t.key.toUpperCase()) : null),
      h('div', { role: 'menu', 'aria-label': `${t.label} options` }, t.variants!.map((v) =>
        h('button', { class: 'item', type: 'button', role: 'menuitemradio', 'aria-checked': String(v.id === t.variant), onclick: () => { closePopover(); mode.tool = t.id; ctx.setVariant(t.id, v.id); } },
          glyphEl(v.label, v.glyph), v.label, v.key ? h('kbd', {}, v.key.toUpperCase()) : null)))), compact && prefs().handed !== 'left' ? 'left' : 'right', `${t.label} options`);
  }

  function customize(anchor: HTMLElement): void {
    const build = (): HTMLElement => {
      const tp = toolPrefs(stage);
      const hidden = new Set(tp.hidden ?? []);
      const list = railToolsAll();
      const move = (i: number, d: number) => {
        const ids = list.map((t) => t.id);
        const [x] = ids.splice(i, 1);
        ids.splice(i + d, 0, x!);
        setToolPrefs(stage, { order: ids });
        holder.replaceChildren(build());
      };
      return h('div', { class: 'w-250' },
        h('h4', {}, `${DESK_META[stage].label} tools`),
        list.map((t, i) => {
          const box = h('input', { type: 'checkbox', checked: !hidden.has(t.id), 'aria-label': `Show ${t.label}` });
          box.addEventListener('change', () => {
            const next = new Set(toolPrefs(stage).hidden ?? []);
            if (box.checked) next.delete(t.id);
            else next.add(t.id);
            setToolPrefs(stage, { hidden: [...next] });
          });
          return h('div', { class: 'row' },
            h('label', {}, box, glyphEl(t.label, t.glyph), t.label),
            h('button', { type: 'button', 'aria-label': `Move ${t.label} up`, disabled: i === 0, onclick: () => move(i, -1) }, '↑'),
            h('button', { type: 'button', 'aria-label': `Move ${t.label} down`, disabled: i === list.length - 1, onclick: () => move(i, 1) }, '↓'));
        }),
        h('div', { class: 'sep' }),
        h('button', { class: 'item', type: 'button', onclick: () => { setToolPrefs(stage, null); holder.replaceChildren(build()); } }, h('span', { 'aria-hidden': 'true' }, '↺'), 'Restore defaults'),
        h('p', { class: 'note m-4-8' }, 'Hidden tools keep their shortcut keys.'));
    };
    const railToolsAll = () => {
      const order = toolPrefs(stage).order ?? [];
      const rank = (id: string) => {
        const i = order.indexOf(id);
        return i < 0 ? 1000 + mode.tools.findIndex((t) => t.id === id) : i;
      };
      return [...mode.tools].sort((a, b) => rank(a.id) - rank(b.id));
    };
    const holder = h('div', {}, build());
    popover(anchor, holder, prefs().layout === 'focus' ? 'below' : 'right', 'Customize tools');
  }

  function renderRail(): void {
    const { scrollLeft, scrollTop } = toolRail;
    const items: HTMLElement[] = [];
    const available = railTools();
    const simple = prefs().layout === 'simple' && stage === 'draw';
    const essentials = new Set(['ink', 'pencil', 'smudge', 'eraser', 'fill', 'select', 'layerpick', 'pixels', 'tone']);
    const visible = simple ? available.filter((t) => essentials.has(t.id) || t.id === mode.tool) : available;
    function toolButton(t: Tool): HTMLElement {
      const v = t.variants?.find((x) => x.id === t.variant);
      const label = v ? `${t.label}: ${v.label}` : t.label;
      const b = h('button', { class: 'tool', type: 'button', 'aria-pressed': String(t.id === mode.tool), 'aria-haspopup': t.variants ? 'menu' : null,
        title: `${label}${t.key ? ` (${t.key.toUpperCase()})` : ''}${t.variants ? ' · right-click for options' : ''}` },
        // the chosen variant's own icon when it has one (each eraser shows what it erases)
        glyphEl(v && iconFor(v.label) && !LASSO_SHAPES.has(v.label) ? v.label : t.label, v?.glyph ?? t.glyph, 20), h('em', {}, t.label), t.variants ? h('i', { class: 'more', 'aria-hidden': 'true' }) : null);
      b.setAttribute('aria-label', label);
      b.addEventListener('click', () => {
        if (t.variants && mode.tool === t.id) flyout(t, b);
        else selectTool(t.id);
      });
      b.addEventListener('contextmenu', (e) => {
        if (!t.variants) return;
        e.preventDefault();
        flyout(t, b);
      });
      let hold = 0;
      b.addEventListener('pointerdown', (e) => {
        if (!t.variants || e.pointerType === 'mouse') return;
        hold = window.setTimeout(() => flyout(t, b), 450);
      });
      b.addEventListener('pointerup', () => clearTimeout(hold));
      b.addEventListener('pointerleave', () => clearTimeout(hold));
      b.addEventListener('pointercancel', () => clearTimeout(hold));
      return b;
    }
    if (simple || prefs().layout === 'focus') {
      for (const cluster of clustersFor(stage, visible)) {
        items.push(h('div', { class: 'tool-cluster', role: 'group', 'aria-label': cluster.id + ' tools' }, cluster.tools.map(toolButton)));
      }
    } else {
      let group: string | undefined;
      for (const t of visible) {
        if (items.length && t.group !== group) items.push(h('hr', { 'aria-hidden': 'true' }));
        group = t.group;
        items.push(toolButton(t));
      }
    }
    const opt = h('button', { class: 'railopt', type: 'button', 'aria-label': 'Customize tools', title: 'Customize tools' }, icon('customize', 18));
    opt.addEventListener('click', () => customize(opt));
    if (simple) {
      const more = h('button', { class: 'tool', type: 'button', 'aria-label': 'More tools', 'aria-haspopup': 'dialog' }, h('span', {}, '⋯'), h('em', {}, 'More'));
      more.addEventListener('click', () => popover(more, h('div', {}, available.filter((t) => !essentials.has(t.id)).map((t) =>
        h('button', { class: 'item', type: 'button', onclick: () => { closePopover(); selectTool(t.id); } }, glyphEl(t.label, t.glyph), t.label, t.key ? h('kbd', {}, t.key.toUpperCase()) : null))), prefs().handed === 'left' ? 'right' : 'left', 'More tools'));
      items.push(more);
    }
    toolRail.replaceChildren(...items, opt);
    if (!simple && prefs().layout !== 'focus') fitRail(visible, opt);
    toolRail.scrollLeft = scrollLeft;
    toolRail.scrollTop = scrollTop;
  }

  const leaves = (t: Tool) => (t.keep === 'rare' ? 0 : t.keep === 'core' ? 2 : 1);

  /**
   * A short rail first tightens its buttons, then moves whole tools into More (rarely used ones
   * first). Every tool left on the rail keeps its name, and the current tool always stays.
   */
  function fitRail(visible: Tool[], opt: HTMLElement): void {
    const fits = () => toolRail.scrollHeight <= toolRail.clientHeight + 1;
    toolRail.classList.remove('snug');
    if (!toolRail.clientHeight || fits()) return;
    toolRail.classList.add('snug');
    if (fits()) return;
    const more = h('button', { class: 'tool rail-more', type: 'button', 'aria-label': 'More tools', 'aria-haspopup': 'menu', title: 'More tools' }, h('span', {}, '⋯'), h('em', {}, 'More'));
    toolRail.insertBefore(more, opt);
    const buttons = [...toolRail.querySelectorAll<HTMLElement>('.tool:not(.rail-more)')];
    const candidates = visible.map((tool, i) => ({ tool, el: buttons[i]! }))
      .filter(({ el }) => el.getAttribute('aria-pressed') !== 'true')
      .reverse()
      .sort((x, y) => leaves(x.tool) - leaves(y.tool));
    const gone = new Set<Tool>();
    // dividers with nothing left between them go too
    const tidy = () => {
      for (const hr of toolRail.querySelectorAll('hr')) {
        const next = hr.nextElementSibling;
        if (!hr.previousElementSibling || !next || next.tagName === 'HR' || next === more) hr.remove();
      }
    };
    for (const { tool, el } of candidates) {
      if (fits() || visible.length - gone.size <= 3) break;
      el.remove();
      gone.add(tool);
      tidy();
    }
    if (!gone.size) { more.remove(); return; }
    more.addEventListener('click', () => popover(more, h('div', { role: 'menu', 'aria-label': 'More tools' }, visible.filter((t) => gone.has(t)).map((t) =>
      h('button', { class: 'item', type: 'button', role: 'menuitem', onclick: () => { closePopover(); selectTool(t.id); } }, glyphEl(t.label, t.glyph), t.label, t.key ? h('kbd', {}, t.key.toUpperCase()) : null))), 'right', 'More tools'));
  }

  // Minimal's corner bubbles (Draw and Caption); made once the screen exists
  let corners: Corners | null = null;
  function chrome(): void {
    renderRail();
    corners?.refresh();
    const t = mode.tools.find((x) => x.id === mode.tool);
    const v = t?.variants?.find((x) => x.id === t.variant);
    ctxOverflow = [];
    ctxMoreBox.replaceChildren();
    ctxBar.replaceChildren(h('span', { class: 'ctx-name' }, v ? `${t!.label} · ${v.label}` : t?.label ?? DESK_META[stage].label));
    mode.ctx(ctxBar);
    const options = Array.from(ctxBar.children).slice(1).some((el) => !el.matches('.hint, .document-option'));
    ctxBar.classList.toggle('no-options', !options);
    screen.classList.toggle('has-options', options);
    if (options && mode.resetOptions && screen.matches('.focus, .simple')) ctxBar.append(h('button', { class: 'btn', type: 'button', onclick: mode.resetOptions }, 'Reset'));
    fitCtx();
    actions.refresh();
    insp.replaceChildren();
    mode.inspector(insp);
    if (mode.pane) mode.pane(paneHost);
    strip.update(mode.states?.() ?? []);
  }

  // ---- header, focus corner, stage rail
  const idx = book.pages.indexOf(page);
  const pageHash = (i: number) => `#desk/${book.id}/${book.pages[i]!.id}/${stage}`;
  const jump = () => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const list = h('div', { class: 'page-jump' }, book.pages.map((item, i) => h('button', {
      class: i === idx ? 'btn primary' : 'btn', type: 'button', 'aria-current': i === idx ? 'page' : null,
      onclick: () => { modal.close('go'); if (i !== idx) go(pageHash(i)); },
    }, h('strong', {}, 'Page ' + (i + 1)), item.beats[0]?.desc ? h('small', {}, item.beats[0].desc) : null)));
    const modal = openModal<'close' | 'go'>({ title: 'Jump to page', ariaLabel: 'Jump to page', content: list, cancelId: 'close', actions: [{ id: 'close', label: 'Close' }], onClose: () => trigger?.focus() });
    list.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus();
  };
  const save = h('span', { class: 'save', 'aria-live': 'polite' });
  const compactSave = h('span', { class: 'save', 'aria-live': 'polite' });
  const viewReadouts: HTMLButtonElement[] = [];
  function viewButton(): HTMLButtonElement {
    const button = h('button', { class: 'btn canvas-view', type: 'button', 'aria-label': 'Canvas view 100% · 0°', 'aria-haspopup': 'dialog', title: 'Canvas zoom and rotation' }, '100% · 0°');
    button.onclick = () => {
      const center = () => ({ x: stageRect.width / 2, y: stageRect.height / 2 });
      const update = (zoom: number, angle: number) => {
        const position = center();
        changeView(position, geom().toPage(position), zoom, angle);
      };
      const turn = (degrees: number) => {
        update(view.zoom, view.angle + degrees);
        const range = controls.querySelector<HTMLInputElement>('[aria-label="Canvas rotation"]')!;
        range.value = String(Math.round(view.angle));
        range.dispatchEvent(new Event('input'));
      };
      const controls = h('div', { class: 'canvas-view-options' },
        slider('Canvas zoom', MIN_ZOOM * 100, MAX_ZOOM * 100, 1, Math.round(view.zoom * 100), (v) => v + '%', (v) => update(v / 100, view.angle)),
        slider('Canvas rotation', -180, 180, 1, Math.round(view.angle), (v) => v + '°', (v) => update(view.zoom, v)),
        h('div', { class: 'canvas-view-actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => turn(-90) }, 'Rotate left'),
          h('button', { class: 'btn', type: 'button', onclick: () => turn(90) }, 'Rotate right'),
          h('button', { class: 'btn', type: 'button', onclick: () => { resetView(); closePopover(); button.focus(); } }, 'Fit page')),
        h('p', { class: 'note' }, 'Pinch or twist with two fingers. On a mouse, hold Alt and scroll to rotate.'),
      );
      popover(button, controls, button.closest('.chrome-status') ? 'above' : 'below', 'Canvas view');
    };
    viewReadouts.push(button);
    return button;
  }
  const undoBtns: HTMLButtonElement[] = [];
  const redoBtns: HTMLButtonElement[] = [];
  const undoBtn = () => {
    const b = h('button', { class: 'icon', type: 'button', 'aria-label': 'Undo', title: titleWithKey('Undo', 'key.undo'), onclick: () => studio.undo() }, '↶');
    undoBtns.push(b);
    return b;
  };
  const redoBtn = () => {
    const b = h('button', { class: 'icon', type: 'button', 'aria-label': 'Redo', title: titleWithKey('Redo', 'key.redo', 'key.redo.alt'), onclick: () => studio.redo() }, '↷');
    redoBtns.push(b);
    return b;
  };
  const status = () => {
    save.dataset.state = studio.saveState;
    save.textContent = { idle: '', dirty: 'Unsaved', saving: 'Saving…', saved: 'Saved', error: `Not saved: ${studio.saver.error ?? ''}` }[studio.saveState];
    compactSave.dataset.state = save.dataset.state;
    if (compactSave.textContent !== save.textContent) compactSave.textContent = save.textContent;
    actions.refresh();
    for (const b of undoBtns) b.disabled = !studio.history.canUndo;
    for (const b of redoBtns) b.disabled = !studio.history.canRedo;
    corners?.refresh();
  };

  const rail = h('nav', { class: 'stagerail', 'aria-label': 'Desks' },
    STAGES.map((s, i) =>
      h('button', { type: 'button', 'aria-current': String(s === stage), title: titleWithKey(DESK_META[s].label, `key.desk.${s}`), onclick: () => go(`#desk/${book.id}/${page.id}/${s}`) },
        glyphEl(DESK_META[s].label, DESK_META[s].glyph, 18), h('b', {}, DESK_META[s].label), h('small', {}, STATE_LABEL[page.state[s]]))),
  );

  const doneBtn = h('button', { class: 'btn', type: 'button', onclick: () => {
    const next = page.state[stage] === 2 ? 1 : 2;
    page.state[stage] = next;
    studio.saver.markDirty();
    doneBtn.textContent = next === 2 ? 'Done ✓' : 'Mark done';
    rail.querySelector('[aria-current="true"] small')!.textContent = STATE_LABEL[next]!;
  } }, page.state[stage] === 2 ? 'Done ✓' : 'Mark done');

  // tooltips follow a rebind without reloading the desk
  const retitle = () => {
    for (const b of undoBtns) b.title = titleWithKey('Undo', 'key.undo');
    for (const b of redoBtns) b.title = titleWithKey('Redo', 'key.redo', 'key.redo.alt');
    rail.querySelectorAll('button').forEach((b, i) => { b.title = titleWithKey(DESK_META[STAGES[i]!].label, `key.desk.${STAGES[i]}`); });
  };
  const offGestures = gesturePrefs.onChange(retitle);
  const narrowInspector = h('button', { class: 'btn studio-inspector-toggle', type: 'button', 'aria-label': 'Show inspector', 'aria-pressed': 'false' }, 'Inspector');
  const deskSelect = h('select', { 'aria-label': 'Desk' }, STAGES.map((s) => h('option', { value: s, selected: s === stage }, DESK_META[s].label)));
  deskSelect.addEventListener('change', () => go(`#desk/${book.id}/${page.id}/${deskSelect.value}`));
  const spreadPreview = spreadButton(studio, page, stage, go);
  const pageButton = h('button', { class: 'btn', type: 'button', 'aria-label': `${idx + 1} / ${book.pages.length}, jump to page`, onclick: jump }, (idx + 1) + ' / ' + book.pages.length + ' ▾');
  const pin = h('button', { class: 'icon', type: 'button', 'aria-label': 'Pin interface', title: 'Pin interface', onclick: () => setPrefs({ autoHide: !prefs().autoHide }) }, '⌖');
  const display: ChromeAction = { label: 'Display settings', glyph: '◐', run: (b) => displayMenu(b, { layout: true, composition, shell: true }) };
  const inspect: ChromeAction = { label: 'Inspector', glyph: '☰', run: (b) => toggleInspector(b), pressed: () => screen.classList.contains('insp-open') };
  const exportAction: ChromeAction = { label: 'Export', glyph: '↗', run: () => openExport(studio, stage === 'print' ? 'print' : 'files') };
  // Plan and letter here, then continue drawing elsewhere: the Export center's PSD tab, on this page.
  const drawingExport = stage === 'layout' || stage === 'caption';
  const exportForDrawing = () => openExport(studio, 'apps', { page: idx + 1 });
  const drawingAction: ChromeAction = { label: 'Export for drawing', glyph: '⇲', run: exportForDrawing };
  // One Export button in the header. Layout and Caption open a menu that also offers the PSD
  // handoff, so the bar never needs a second wide button.
  const exportHeader = h('button', { class: 'btn bar-export', type: 'button', 'aria-haspopup': drawingExport ? 'menu' : null }, drawingExport ? 'Export ▾' : 'Export');
  exportHeader.addEventListener('click', () => {
    if (!drawingExport) { openExport(studio, stage === 'print' ? 'print' : 'files'); return; }
    const item = (label: string, note: string, run: () => void) => h('button', { class: 'item', type: 'button', role: 'menuitem', onclick: () => { close(); run(); } },
      h('span', { class: 'item-text' }, h('b', {}, label), h('small', {}, note)));
    const close = popover(exportHeader, h('div', { class: 'chrome-menu', role: 'menu', 'aria-label': 'Export' },
      item('Export files…', 'Images, PDF, comic archive, book file', () => openExport(studio, 'files')),
      item('Export for drawing…', 'Layered PSD of page ' + (idx + 1) + ' for another app', exportForDrawing)), 'below', 'Export');
  });
  // Secondary view buttons; on narrow screens (iPad portrait) they fold into one View menu so
  // the bar never pushes Export off-screen.
  const headerSpread = spreadButton(studio, page, stage, go);
  const headerDisplay = displayButton(true, composition, true);
  // one chooser for Studio, Simple and Focus, each saying what it shows
  const headerInterface = h('button', { class: 'btn interface-btn', type: 'button', 'aria-haspopup': 'menu', title: `Interface: ${interfaceName()}. Choose how much shows.` }, 'Interface');
  headerInterface.addEventListener('click', () => chooseInterface(headerInterface));
  const barExtras = [headerSpread, headerDisplay,
    h('button', { class: 'icon', type: 'button', 'aria-label': 'Manual', title: 'Manual: ' + DESK_META[stage].label + ' desk', onclick: () => openManual(stage) }, '?'),
    headerInterface];
  for (const b of barExtras) b.classList.add('bar-extra');
  doneBtn.classList.add('bar-done');
  const viewMenu = h('button', { class: 'btn bar-view', type: 'button', 'aria-haspopup': 'menu', title: 'Spread preview, display, interface and the manual' }, 'View ▾');
  viewMenu.addEventListener('click', () => {
    const item = (label: string, run: () => void, keyId?: string) => h('button', { class: 'item', type: 'button', role: 'menuitem', onclick: () => { close(); run(); } }, label, keyId ? keyCap(keyId) : null);
    // on a phone the bar keeps only the essentials; whatever it hid is offered here
    const hidden = (el: Element | null | undefined) => !!el && (el as HTMLElement).offsetWidth === 0;
    const bar = screen.querySelector('.desk-bar');
    const pagerHidden = hidden(bar?.querySelector('.pager > button:not(.page-jump-trigger)'));
    const zoomBtn = bar?.querySelector<HTMLButtonElement>('.canvas-view');
    const close = popover(viewMenu, h('div', { class: 'chrome-menu', role: 'menu', 'aria-label': 'View' },
      ...(hidden(exportHeader) ? [item(drawingExport ? 'Export files…' : 'Export…', () => openExport(studio, stage === 'print' ? 'print' : 'files')),
        ...(drawingExport ? [item('Export for drawing…', exportForDrawing)] : [])] : []),
      ...(hidden(narrowInspector) && insp.childElementCount ? [item(screen.classList.contains('insp-open') ? 'Hide inspector' : 'Show inspector', () => toggleInspector(viewMenu))] : []),
      ...(pagerHidden ? [
        ...(idx > 0 ? [item('Previous page', () => go(pageHash(idx - 1)))] : []),
        ...(idx < book.pages.length - 1 ? [item('Next page', () => go(pageHash(idx + 1)))] : []),
      ] : []),
      ...(zoomBtn && hidden(zoomBtn) ? [item('Fit page', resetView, 'key.fit')] : []),
      item(headerSpread.getAttribute('aria-label') ?? 'Spread preview', () => headerSpread.click()),
      item('Comic review', () => openReview(studio, page, stage, go)),
      item('Display settings…', () => displayMenu(viewMenu, { layout: true, composition, shell: true })),
      item(`Interface: ${interfaceName()}…`, () => chooseInterface(viewMenu)),
      item('Manual: ' + DESK_META[stage].label + ' desk', () => openManual(stage)),
      ...(doneBtn.offsetWidth === 0 ? [item(page.state[stage] === 2 ? 'Page done ✓ (mark in progress)' : 'Mark page done', () => doneBtn.click())] : [])), 'below', 'View');
  });
  const deskActions = mode.actions ?? [];
  const primary = stage === 'layout' ? [...deskActions, exportAction, display, inspect] : [...deskActions, display, inspect, exportAction];
  const moreButton = () => actions.querySelector<HTMLButtonElement>('[aria-label="More document actions"]')!;
  const actions = chromeActions([
    { label: 'Comic review', glyph: '◫', run: () => openReview(studio, page, stage, go) },
    ...primary,
    ...(drawingExport ? [drawingAction] : []),
    { label: 'Previous page', disabled: () => idx === 0, run: () => go(pageHash(idx - 1)) },
    { label: 'Next page', disabled: () => idx === book.pages.length - 1, run: () => go(pageHash(idx + 1)) },
    ...(stage !== 'script' ? [{ label: 'Fit page', keyId: 'key.fit', run: resetView }] : []),
    { label: 'Interface…', run: () => { chooseInterface(moreButton()); } },
    { label: 'Mark page done', run: () => doneBtn.click(), pressed: () => page.state[stage] === 2 },
    { label: 'Manual', run: () => openManual(stage) },
    { label: spreadPreview.getAttribute('aria-label')!, run: () => spreadPreview.click() },
  ], () => [
    h('label', { class: 'row' }, 'Desk', deskSelect),
    ...(prefs().layout === 'focus' && pin.offsetWidth === 0 ? [
      h('button', { class: 'item', type: 'button', 'aria-pressed': String(!prefs().autoHide), onclick: () => { closePopover(); moreButton().focus(); pin.click(); } }, 'Pin interface'),
    ] : []),
    ...(mode.tools.length ? [h('button', { class: 'item', type: 'button', onclick: () => { closePopover(); moreButton().focus(); customize(moreButton()); } }, 'Customize tools')] : []),
  ]);
  const nav = h('div', { class: 'chrome-nav', role: 'group', 'aria-label': 'Page navigation' },
    h('button', { class: 'icon', type: 'button', 'aria-label': 'Back to book', onclick: () => go('#book/' + book.id) }, '←'),
    pageButton, undoBtn(), redoBtn(), pin);
  const top = h('div', { class: 'chrome-top', role: 'toolbar', 'aria-label': 'Canvas navigation and actions' }, nav, actions);
  const compactStatus = h('div', { class: 'chrome-status' }, compactSave, stage !== 'script' ? viewButton() : null);
  document.title = `${DESK_META[stage].label}, page ${idx + 1} – inkflo`;
  const screen = h('div', { class: 'screen', 'data-desk': stage },
    h('h1', { class: 'sr-only' }, `${DESK_META[stage].label} desk, page ${idx + 1} of ${book.pages.length}`),
    h('button', { class: 'skip-link', type: 'button', onclick: () => stageEl.focus() }, 'Skip to the page'),
    h('header', { class: 'bar desk-bar' },
      h('button', { class: 'icon', type: 'button', 'aria-label': 'Back to book', onclick: () => go(`#book/${book.id}`) }, '←'),
      h('div', { class: 'crumb' }, h('a', { href: `#book/${book.id}` }, book.title), h('b', {}, '/'), h('strong', {}, `Page ${idx + 1}`), h('b', {}, '/'), h('span', {}, DESK_META[stage].label)),
      h('span', { class: 'spacer' }),
      h('div', { class: 'pager' },
        h('button', { type: 'button', 'aria-label': 'Previous page', disabled: idx === 0, onclick: () => go(pageHash(idx - 1)) }, '‹'),
        h('button', { type: 'button', class: 'page-jump-trigger', 'aria-label': `${idx + 1} / ${book.pages.length}, jump to page`, title: 'Jump to page', onclick: jump }, `${idx + 1} / ${book.pages.length} ▾`),
        h('button', { type: 'button', 'aria-label': 'Next page', disabled: idx === book.pages.length - 1, onclick: () => go(pageHash(idx + 1)) }, '›')),
      save, undoBtn(), redoBtn(), narrowInspector, stage !== 'script' ? viewButton() : null,
      ...barExtras, viewMenu, doneBtn,
      exportHeader),
    ctxBar,
    h('div', { class: `work${mode.tools.length ? '' : ' norail'}` }, toolRail, stageEl, insp),
    rail, top, compactStatus, message.el, mode.compactControls ?? null,
  );
  let inspectorTrigger: HTMLElement | null = null;
  const toggleInspector = (trigger?: HTMLElement) => {
    const on = !screen.classList.contains('insp-open');
    screen.classList.toggle('insp-open', on);
    if (on && trigger) inspectorTrigger = trigger;
    if (!on) {
      if (inspectorTrigger?.offsetWidth) inspectorTrigger.focus();
      else if (screen.matches('.focus, .simple')) moreButton().focus();
      else narrowInspector.focus();
      inspectorTrigger = null;
    }
    actions.refresh();
    for (const b of [narrowInspector]) {
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', on ? 'Hide inspector' : 'Show inspector');
    }
  };
  narrowInspector.addEventListener('click', () => toggleInspector(narrowInspector));
  root.replaceChildren(screen);
  const railOff = placeRailMark(rail, STAGES.indexOf(stage));
  const arriveOff = trail && trail.stage !== stage ? arrive(screen) : () => {};
  if (mode.pane) stageEl.append(paneHost);
  const idle = autoHideChrome(screen, [top, ctxBar, toolRail, insp, compactStatus, message.el, strip.el, ...(mode.sidebar ? [mode.sidebar] : []), ...(mode.compactControls ? [mode.compactControls] : [])]);

  if (stage === 'draw' || stage === 'caption') {
    const desks = STAGES.map((s) => h('button', { class: 'item', type: 'button', role: 'menuitemradio', 'aria-checked': String(s === stage),
      onclick: () => go(`#desk/${book.id}/${page.id}/${s}`) }, glyphEl(DESK_META[s].label, DESK_META[s].glyph, 18), DESK_META[s].label));
    corners = cornerBubbles({
      tools: toolRail, settings: ctxBar, panel: insp,
      panelName: stage === 'draw' ? 'Layers' : 'Balloon', panelIcon: stage === 'draw' ? 'layers' : 'caption',
      undo: () => studio.undo(), redo: () => studio.redo(),
      canUndo: () => studio.history.canUndo, canRedo: () => studio.history.canRedo,
      pageItems: (close) => {
        const item = (label: string, run: () => void, disabled = false) => h('button', { class: 'item', type: 'button', role: 'menuitem', disabled, onclick: () => { close(); run(); } }, label);
        const anchor = () => screen.querySelector<HTMLElement>('[data-corner="bottom-left"] button')!;
        return [
          item('Back to book', () => go(`#book/${book.id}`)),
          item('Previous page', () => go(pageHash(idx - 1)), idx === 0),
          item('Next page', () => go(pageHash(idx + 1)), idx === book.pages.length - 1),
          h('div', { class: 'sep' }), h('div', { class: 'menu-label' }, `Page ${idx + 1} of ${book.pages.length} · desks`), ...desks.map((d) => { d.addEventListener('click', () => close()); return d; }),
          h('div', { class: 'sep' }),
          item('Interface…', () => chooseInterface(anchor())),
          item('Export…', () => openExport(studio, 'files')),
          item('Manual', () => openManual(stage)),
        ];
      },
    });
    screen.append(corners.el);
  }

  function applyLayout(): void {
    const minimal = prefs().layout === 'minimal' && !!corners;
    screen.classList.toggle('classroom', prefs().classroom);
    screen.classList.toggle('focus', prefs().layout === 'focus' || minimal);
    screen.classList.toggle('minimal', minimal);
    if (!minimal) corners?.close();
    screen.classList.toggle('simple', prefs().layout === 'simple' && stage === 'draw');
    const compact = screen.matches('.focus, .simple');
    if (mode.sidebar) {
      const parent = compact ? screen : stageEl;
      if (mode.sidebar.parentElement !== parent) parent.append(mode.sidebar);
    }
    screen.dataset.handed = prefs().handed;
    pin.setAttribute('aria-pressed', String(!prefs().autoHide));
    idle.wake();
  }
  function toggleLayout(): void {
    const next = prefs().layout === 'focus' ? 'studio' : 'focus';
    setPrefs({ layout: next });
    toast(next === 'focus' ? 'Focus layout · Tab or ⤡ returns to Studio' : 'Studio layout', 1600);
  }
  applyLayout();
  chrome();
  status();

  stageRect = stageEl.getBoundingClientRect();
  const ro = new ResizeObserver(() => { stageRect = stageEl.getBoundingClientRect(); ctx.request(); });
  ro.observe(stageEl);
  const offStudio = studio.on(() => {
    status();
    ctx.request();
  });
  const offPrefs = onPrefs(() => {
    colors = readColors();
    applyLayout();
    renderRail();
    strip.update(mode.states?.() ?? []);
    ctx.request();
  });
  // own edits refresh their panels themselves; undo/redo may change anything they show
  const onUndo = () => {
    chrome();
    ctx.request();
  };
  studio.afterUndo.add(onUndo);
  const offHistory = () => studio.afterUndo.delete(onUndo);
  // Tab is a layout shortcut for a mouse or pen user with nothing focused. Someone who has not pointed at
  // anything yet (a keyboard user) needs Tab to move focus, and Shift+Tab always does.
  let pointed = false;
  const onPointer = () => { pointed = true; };
  window.addEventListener('pointerdown', onPointer, true);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab' && e.shiftKey) pointed = false;
    if ((e.defaultPrevented && !isZoomKey(e)) || document.querySelector('dialog[open]')) return;
    const t = e.target as HTMLElement | null;
    const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    const redoKey = gesturePrefs.matches('key.redo', e) || gesturePrefs.matches('key.redo.alt', e);
    if (redoKey || gesturePrefs.matches('key.undo', e)) {
      if (typing) return;
      e.preventDefault();
      if (redoKey) studio.redo();
      else studio.undo();
      return;
    }
    if (e.key === 'Escape' && !typing && mode.cancelInteraction?.()) { message.clearHint(); e.preventDefault(); return; }
    if (e.key === 'Escape' && message.clearHint()) { e.preventDefault(); return; }
    if (e.key === 'Escape' && screen.classList.contains('insp-open')) {
      toggleInspector();
      e.preventDefault();
      return;
    }
    if (typing || t?.closest('.layer-picker')) return;
    if (!prefs().singleKeys && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) return;
    // Tab toggles the layout only after a mouse or pen press and while nothing has keyboard focus, so Tab still moves focus
    if (gesturePrefs.matches('key.layout', e) && pointed && (document.activeElement === document.body || document.activeElement === null)) {
      e.preventDefault();
      toggleLayout();
      return;
    }
    if (e.key === ' ') {
      spaceDown = true;
      return;
    }
    if (mode.key?.(e)) {
      e.preventDefault();
      return;
    }
    if (primaryPointer !== null) return;
    const deskKey = STAGES.find((s) => gesturePrefs.matches(`key.desk.${s}`, e));
    if (deskKey) {
      go(`#desk/${book.id}/${page.id}/${deskKey}`);
      return;
    }
    if (gesturePrefs.matches('key.fit', e)) {
      resetView();
      return;
    }
    // Ctrl/Cmd and + - 0 zoom the canvas (the browser's own page zoom is blocked app-wide)
    if (isZoomKey(e) && !mode.pane) {
      if (prefs().browserZoom) return;
      e.preventDefault();
      if (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0') resetView();
      else {
        const at = local({ x: stageRect.left + stageRect.width / 2, y: stageRect.top + stageRect.height / 2 });
        changeView(at, geom().toPage(at), view.zoom * (e.key === '-' || e.key === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract' || e.key === 'Subtract' ? 1 / 1.2 : 1.2), view.angle);
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    for (const tool of mode.tools) {
      const v = tool.variants?.find((x) => x.key?.toLowerCase() === k);
      if (v) {
        mode.tool = tool.id;
        ctx.setVariant(tool.id, v.id);
        return;
      }
      if (tool.key?.toLowerCase() === k) {
        selectTool(tool.id);
        return;
      }
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === ' ') spaceDown = false;
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKeyUp);
  const onFonts = () => {
    if (!(document.activeElement instanceof Element && document.activeElement.closest('input, textarea, [contenteditable]'))) ctx.chrome();
    ctx.request();
  };
  window.addEventListener(FONT_EVENT, onFonts);
  // Coming from a desk that framed the page differently: ease across, and let any input land it.
  if (trail && trail.page === page.id && viewGroup(trail.stage) !== viewGroup(stage)) {
    glide = glideView(view, trail.view, recallView(page.id, stage), () => ctx.request());
    const land = () => glide?.cancel();
    stageEl.addEventListener('pointerdown', land, true);
    stageEl.addEventListener('wheel', land, true);
  }
  ctx.request();

  return () => {
    glide?.cancel();
    leaving(book.id, page.id, stage, view);
    rememberView(page.id, stage, view);
    railOff();
    arriveOff();
    idle.dispose();
    message.clearHint();
    ro.disconnect();
    offStudio();
    offPrefs();
    offGestures();
    offHistory();
    closePopover();
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('pointerdown', onPointer, true);
    window.removeEventListener('copy', onCopy);
    window.removeEventListener(MARK_EVENT, onMarks);
    window.removeEventListener('paste', onPaste);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener(FONT_EVENT, onFonts);
    mode.dispose?.();
    studio.residency.unpin(art);
    if (raf) cancelAnimationFrame(raf);
  };
}
