import type { CaptionSpec, LetterSize } from '../engine/lettering/spec';
import type { CaptionStyle } from '../engine/lettering/styles';
import type { BrushSettings } from '../engine/core/brush';
import type { PerspectivePreset, PerspectiveSetup } from '../geom/perspective';

/**
 * The book document (BUILD-HANDOFF §3). This is the truth every desk edits.
 *
 * Panels, gutters, thumbnails and print sheets are derived from it and never stored (rule 1).
 * Art is a tree of typed layers in groups (EXPLORE-DESK-UI §2, §13): a Background group under
 * the panels, a group per detected panel (masked to the panel), and an Over-panels group on top.
 * Each layer keeps its strokes and fills as data; its pixels live on a canvas managed by
 * `draw/residency.ts` and are saved as content-addressed PNG assets (`doc/schema.ts`).
 */

export type Stage = 'script' | 'layout' | 'draw' | 'caption' | 'print';
export const STAGES: readonly Stage[] = ['script', 'layout', 'draw', 'caption', 'print'];

/** The line passes a brush can draw in (its colour and print behaviour). */
export type Pass = 'pencil' | 'ink' | 'colour';
export const PASSES: readonly Pass[] = ['pencil', 'ink', 'colour'];

export type CutMode = 'across' | 'panel';
export type StageState = 0 | 1 | 2; // todo / wip / done

export interface Pt {
  x: number;
  y: number;
}

export interface Cut {
  id: string;
  mode: CutMode;
  /** Use the actual swipe between its off-page endpoints. */
  bounded?: boolean;
  /** Raw stroke, page units (inches from the trim's top-left). */
  pts: Pt[];
  /** Frozen path for mode "panel"; absent for "across". */
  extended?: Pt[];
  /** Two cubic handles between the first and last boundary points. */
  handles?: [Pt, Pt];
}

/** How a panel follows the one before it (docs/research/craft-features.md #2). Optional; absent = unset. */
export const TRANSITIONS = [
  { id: 'moment', label: 'Moment to moment', short: 'Moment', hint: 'A small step in time; holds a beat.', hue: 200 },
  { id: 'action', label: 'Action to action', short: 'Action', hint: 'One action to the next; the workhorse.', hue: 30 },
  { id: 'subject', label: 'Subject to subject', short: 'Subject', hint: 'Same scene, different subject.', hue: 140 },
  { id: 'scene', label: 'Scene to scene', short: 'Scene', hint: 'A jump in place or time.', hue: 285 },
  { id: 'aspect', label: 'Aspect to aspect', short: 'Aspect', hint: 'Wander the scene; mood and place.', hue: 175 },
  { id: 'nonSequitur', label: 'Non sequitur', short: 'Non seq.', hint: 'No logical link, used on purpose.', hue: 350 },
] as const;
export type TransitionId = (typeof TRANSITIONS)[number]['id'];
export const isTransition = (v: unknown): v is TransitionId => TRANSITIONS.some((t) => t.id === v);

/** The five short prompts for a panel (craft-features #1). Each is one optional line. */
export const INTENT_KEYS = [
  { id: 'moment', label: 'Moment', ask: 'What moment is this?' },
  { id: 'frame', label: 'Frame', ask: 'How is it framed?' },
  { id: 'image', label: 'Image', ask: 'What is in the picture?' },
  { id: 'word', label: 'Word', ask: 'What do the words add?' },
  { id: 'flow', label: 'Flow', ask: 'How does it lead on?' },
] as const;
export type IntentKey = (typeof INTENT_KEYS)[number]['id'];
export type PanelIntent = Partial<Record<IntentKey, string>>;
export const MAX_INTENT_CHARS = 200;

export interface Beat {
  id: string;
  desc: string;
  /** Five optional one-line prompts. Absent or empty means skipped. */
  intent?: PanelIntent;
  /** Artist-declared staging, never an automatic clarity score. Points are panel-relative. */
  staging?: { entry?: Pt; exit?: Pt; scene?: string; acting?: string; facing?: 'left' | 'right' | 'neutral'; crossing?: true };
  /** This panel is the page turn: the last thing read before the reader turns the page. */
  turn?: true;
  /** The link from the previous panel to this one. Beats follow panels in reading order. */
  transition?: TransitionId;
  lines: string[];
  dialogue?: DialogueLine[];
  reveal?: { pageId: string; beatId: string };
  card?: { ratio: number; strokes: Pt[][] };
}

export interface DialogueLine {
  id: string;
  /** A relative point inside the assigned panel. Absent uses the beat's reading order. */
  panel?: Pt;
  preset?: string;
  omit?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Lettering (EXPLORE-DESK-UI §6, §18)

/** Points per inch: lettering is stored in points, the unit printers and letterers use. */
export const PT = 72;

/**
 * One balloon, caption box or sound effect. `cap` is 2Dope's live caption model (balloon shape,
 * tails, font, colours…; `engine/lettering/spec.ts`) with every position and length in **points
 * on the page** (1/72 in). Type size comes from the book's style sheet (`LetterSheet`).
 */
export interface Letter {
  id: string;
  cap: CaptionSpec;
  /** Continuation of another balloon on the same page. Only the first balloon owns the script line. */
  continuation?: { after: string; join: 'merge' | 'stack' | 'separate' };
  /** Clockwise degrees around the caption centre. Tail tips stay in page coordinates. */
  rotation?: number;
  /** The script line this lettering comes from: beat id and line index. */
  src?: { beat: string; line: number; lineId?: string };
  /** Starter lettering may be repositioned or removed automatically until refined. */
  generated?: boolean;
  /** Script text last reviewed and deliberately kept separate from this balloon's wording. */
  keptScriptLine?: string;
  /** Who speaks (from "MAYA: …"), for character styles and renames. */
  speaker?: string;
  /** Small on purpose (whispers, background chatter): the readability guard leaves it alone. */
  smallOk?: boolean;
}

/** Kept as the old name for code that only needs "a balloon". */
export type Balloon = Letter;

/** The book's lettering style sheet: house sizes in pt, readability limits, and character styles. */
export interface LetterSheet {
  /** Type size in pt for Small, Body and Big. */
  sizes: Record<LetterSize, number>;
  /** Below this (pt, at print size) lettering is "at risk". */
  warnPt: number;
  /** Below this it "won't read well", and Keep readable snaps up to it. */
  minPt: number;
  /** Default font for new balloons (a bundled font id). */
  font: string;
  /** Character styles by speaker name in capitals. */
  characters: Record<string, CaptionStyle>;
  presets?: Record<string, CaptionStyle>;
  /** Extra outputs to check lettering at, besides print (readability TARGETS names). */
  checks?: string[];
}

export const DEFAULT_SHEET: LetterSheet = {
  sizes: { small: 7.5, body: 9, big: 15 },
  warnPt: 8,
  minPt: 6.5,
  font: 'comic-neue',
  characters: {},
};

export function sheetOf(book: Pick<Book, 'lettering'>): LetterSheet {
  return book.lettering ?? DEFAULT_SHEET;
}

/** One pen stroke as data (BUILD-HANDOFF §3). Page units; `pressure` is parallel to `pts`. */
export interface Stroke {
  pts: Pt[];
  pressure?: number[];
  /** Captured page-relative pen tilt in degrees, parallel to pts. Missing = upright. */
  tiltX?: number[];
  tiltY?: number[];
  /** Captured elapsed milliseconds, parallel to pts and nondecreasing. Missing = legacy synthetic timing. */
  time?: number[];
  /** DPI at which time was captured; replay scales time with pixels to retain speed dynamics. */
  timeDpi?: number;
  /** Base width in page units. */
  w: number;
  brushId: string;
  /** Seed for the brush's deterministic jitter (engine `core/rng.ts`). */
  seed: number;
  /** An eraser stroke on this layer (additive). */
  erase?: boolean;
  /** Drawn with the layer's transparent pixels locked: it only changed pixels that already had paint. */
  lock?: true;
  /** Tool opacity multiplier, independent of the brush preset. */
  opacity?: number;
  /** Optional brush colour. Older strokes use the ink or pencil default. */
  color?: string;
  /** Clipped to the panel its first point is in, as drawn (schema 1 data; no longer drawn). */
  clip?: boolean;
  /** Drawn with this pass's colour (pencil blue / ink black); default: the layer type's. */
  pass?: 'pencil' | 'ink';
  /** Vector lines: a width multiplier per point (adjusted after drawing; missing = 1). */
  pw?: number[];
  /** Vector lines: ends left square by an eraser cut (no taper) at [start, end]. */
  flat?: [boolean, boolean];
  /** Vector lines drawn with the procedural appearance of their brush preset. */
  styledVector?: boolean;
  /** Raster drawing assist, captured in page inches when the stroke was made. */
  symmetry?: { mode: 'vertical' | 'horizontal' | 'quadrant' | 'radial'; cx: number; cy: number };
}

/**
 * One colour fill, replayable (draw/fillkit.ts). A plain bucket is a seed point, colour and gap
 * closing; the optional fields are the fill family's other kinds and settings.
 */
/** A colour gradient across a fill's area (the Colour tool's Gradient). Colours are hex or `transparent`. */
export interface FillGradient {
  kind: 'linear' | 'radial';
  from: Pt;
  to: Pt;
  start: string;
  end: string;
  blend?: 'normal' | 'multiply' | 'screen';
  /** 0–1 (absent = 1). */
  opacity?: number;
  /** Which area: enclosed by lines (default), the flat you start on, or a drawn outline. */
  area?: 'lines' | 'colour' | 'lasso';
  lasso?: Pt[];
}

export interface Fill {
  at: Pt;
  color: string;
  /** A gradient fill: paints a blend across the area instead of one colour. */
  gradient?: FillGradient;
  /** How many of the layer's strokes came before this fill, so a rebuild keeps the order. */
  strokes?: number;
  /** Gap closing in page units. */
  gap: number;
  /** Line alpha (1–254) at or above which a pixel is a wall; default 24. */
  threshold?: number;
  /** Grow (+) or shrink (−) the area past its edge, page units. */
  grow?: number;
  /** Read walls from every visible line layer, not just the group's reference layers. */
  refer?: 'all';
  /** A seed on a line is refused instead of moved (drag fill). */
  exact?: boolean;
  /** Enclose and fill: every closed area inside this loop. */
  lasso?: Pt[];
  /** Leftover brush: unfilled specks under this path take the colour around them. */
  leftover?: { path: Pt[]; r: number };
  /** Laid with the layer's transparent pixels locked: only pixels that already had paint changed. */
  lock?: true;
}

// ---------------------------------------------------------------------------------------------
// Layers

export type LayerType = 'pencil' | 'ink' | 'colour' | 'tone' | 'reference';
export const LAYER_TYPES: readonly LayerType[] = ['pencil', 'ink', 'colour', 'tone', 'reference'];

export interface PlacedImage {
  /** Centre and size in inches on the page. */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  /** Dimensions of the stored source bitmap. */
  pixelWidth: number;
  pixelHeight: number;
  credit?: string;
  /**
   * Collage cut-out: the piece of the image that shows, as a closed outline in image units
   * (x and y in −0.5…0.5 of the placed width and height, centre at 0). Non-destructive: the
   * source pixels stay whole, and the cut moves, scales and turns with the image.
   */
  cutout?: Pt[];
  /** Torn-paper roughness of the cut edge, 0–1. */
  torn?: number;
  /** A paper border around the cut piece: width in inches and colour. */
  edge?: { width: number; color: string };
}

/**
 * How a paint selection was made, as steps replayed in order into a soft mask: draw an area (replace, add to
 * or subtract from what is selected), pick a colour, invert, feather the edge. Positions are page inches
 * in the layer's own space. Colour picks read the layer as it was when the step ran, so replay agrees.
 */
export type SelectionStep =
  | { op: 'replace' | 'add' | 'subtract'; shape: { kind: 'polygon'; pts: Pt[] } | { kind: 'colour'; at: Pt; tolerance: number; contiguous: boolean } }
  | { op: 'invert' }
  | { op: 'feather'; radius: number };

/** A paint selection kept by name: the layer it was made on and the steps that rebuild it. */
export interface SavedSelection {
  id: string;
  name: string;
  layerId: string;
  steps: SelectionStep[];
  /** Feather radius in inches. */
  feather: number;
}

export interface PixelTransform {
  polygon: Pt[];
  /** Keep the original pixels when the lifted selection is placed. */
  copy?: boolean;
  /** Nearest-neighbour resampling: hard pixel edges instead of blended ones. */
  crisp?: boolean;
  /** A selection made with more than one polygon (add, subtract, colour, invert, feather); `polygon` is then just its bounds. */
  selection?: SelectionStep[];
  /** Distort or Warp: where each grid vertex of the lifted rectangle lands (page inches, x then y). Replaces `matrix`. */
  mesh?: { cols: number; rows: number; pts: number[] };
  /** Canvas affine matrix in page inches. */
  matrix: [number, number, number, number, number, number];
  /** Replay this move after these many strokes and fills on the layer. */
  strokes: number;
  fills: number;
}

export interface SmudgeStroke {
  kind: 'smudge';
  points: (Pt & { pressure: number })[];
  size: number;
  strength: number;
  strokes: number;
  fills: number;
}

export const LIQUIFY_MODES = ['push', 'twirl', 'pinch', 'bloat'] as const;
export type LiquifyMode = typeof LIQUIFY_MODES[number];

/** Liquify: dabs along a stroke that push, turn, pinch or bloat the paint under the brush. */
export interface LiquifyStroke extends Omit<SmudgeStroke, 'kind'> {
  kind: 'liquify';
  mode: LiquifyMode;
}

export interface CloneStroke extends Omit<SmudgeStroke, 'kind'> {
  kind: 'clone';
  offset: Pt;
}

export interface PixelAdjustment {
  kind: 'adjustment';
  hue: number;
  sat: number;
  bright: number;
  /** Gaussian blur radius in inches. */
  blur: number;
  strokes: number;
  fills: number;
}

export type PixelEdit = PixelTransform | SmudgeStroke | CloneStroke | LiquifyStroke | PixelAdjustment;

export const TONE_SHAPES = ['dot', 'square', 'diamond', 'line', 'cross'] as const;
/** A tone that changes across the area: a stack of stops from `from` to `to` (page inches). */
export interface ToneGradient {
  kind: 'linear' | 'radial';
  from: Pt;
  to: Pt;
  /** Position 0–1 along the gradient and tone 0–1 there; at least two. */
  stops: { at: number; density: number }[];
}

/** How a painted layer prints as halftone dots (Show as tone). */
export interface ToneScreen {
  shape: typeof TONE_SHAPES[number];
  /** Lines (cells) per inch. */
  frequency: number;
  angle: number;
  /** The one ink the dots print in. */
  color: string;
}

export interface ScreenTone {
  shape: typeof TONE_SHAPES[number];
  frequency: number;
  density: number;
  angle: number;
  color: string;
  /** A gradient tone; `density` is then unused. */
  gradient?: ToneGradient;
  /** Freehand mask in page inches. Otherwise the layer group's mask applies. */
  region?: Pt[];
}

export interface Layer {
  id: string;
  name: string;
  type: LayerType;
  visible: boolean;
  locked: boolean;
  /** 0–1 */
  opacity: number;
  /** In print and exports. */
  prints: boolean;
  /** Colour fills read this layer's lines as walls. */
  fillRef: boolean;
  /** In a panel group: drawn above the borders and gutters, unmasked (the pop-out). */
  overFrame: boolean;
  /**
   * A vector layer (CSP style): its strokes stay editable, drawn as outlines, and its bitmap is
   * only a cache redrawn from them after every edit. No raster strokes or fills on it.
   */
  vector?: boolean;
  /** A screentone layer's first tone area. More areas in the same layer follow in `moreTones`. */
  screenTone?: ScreenTone;
  /** Further tone areas in this layer, drawn after `screenTone`. Older files have none. */
  moreTones?: ScreenTone[];
  /** Print this painted layer as halftone dots (its pixels stay untouched). */
  asTone?: ToneScreen;
  /** A tone layer's blend with what is under it. Absent is normal; multiply lets dots shade the colour beneath. */
  blend?: 'multiply';
  /** A tone layer shows only where the group's colour layers have paint (CSP's clip to the layer below). */
  clipToFill?: true;
  /** Lock transparent pixels: new strokes and fills only change what is already painted here. */
  lockAlpha?: true;
  /** Clip to the layer below: this layer shows only where the layer under it has paint. */
  clipBelow?: true;
  image?: PlacedImage;
  /**
   * An outline around everything on the layer (a border effect): white to lift art off a busy
   * background, black to ink a pasted image so it sits with the line art. Width in inches.
   */
  outline?: { width: number; color: string };
  strokes: Stroke[];
  fills: Fill[];
  pixelTransforms?: PixelEdit[];
}

/** `gutter`: art in the gutters and margins, clipped to outside the panels (borderless pages). */
export type GroupKind = 'background' | 'panel' | 'gutter' | 'over';

export interface LayerGroup {
  id: string;
  kind: GroupKind;
  /** A name the user gave it; panel groups otherwise show their number and beat. */
  name?: string;
  /** Panel groups: a point inside their panel. A group belongs to the panel that holds it. */
  anchor?: Pt;
  visible: boolean;
  locked: boolean;
  opacity: number;
  /** Panel groups: layers are clipped to the panel shape. */
  mask: boolean;
  collapsed?: boolean;
  /** Top of the stack first. */
  layers: Layer[];
}

/** What each type starts with. Every one of these is a switch the user can flip per layer. */
export const TYPE_DEFAULTS: Record<LayerType, { name: string; prints: boolean; fillRef: boolean }> = {
  pencil: { name: 'Pencil', prints: false, fillRef: false },
  ink: { name: 'Ink', prints: true, fillRef: true },
  colour: { name: 'Colour', prints: true, fillRef: false },
  tone: { name: 'Tone', prints: true, fillRef: false },
  reference: { name: 'Reference', prints: false, fillRef: true },
};

/**
 * The layer a clipped layer sits on: the nearest layer below it that is not itself clipped, so a
 * run of clipped layers all follow the same base. `layers` is top first. Null when nothing is below.
 */
export function clipBaseOf(layers: readonly Layer[], index: number): Layer | null {
  for (let j = index + 1; j < layers.length; j++) if (!layers[j]!.clipBelow) return layers[j]!;
  return null;
}

/** Where a new layer of a type goes in a group's stack (higher = nearer the top). */
export const TYPE_RANK: Record<LayerType, number> = { pencil: 5, reference: 4, ink: 3, tone: 2, colour: 1 };

export function newLayer(type: LayerType, id = newId('ly')): Layer {
  const d = TYPE_DEFAULTS[type];
  return { id, name: d.name, type, visible: true, locked: false, opacity: 1, prints: d.prints, fillRef: d.fillRef, overFrame: false, strokes: [], fills: [] };
}

export function newGroup(kind: GroupKind, anchor?: Pt): LayerGroup {
  const g: LayerGroup = { id: newId('gr'), kind, visible: true, locked: false, opacity: 1, mask: kind === 'panel' || kind === 'gutter', layers: [] };
  if (anchor) g.anchor = anchor;
  return g;
}

/** Background under the panels and the Over-panels group above them. Panel groups come from the layout. */
export function baseGroups(): LayerGroup[] {
  return [newGroup('over'), newGroup('background')];
}

/** Panel layout style of a page (additive; absent = the default style). Inches. */
export interface PanelTransform {
  /** Point in the original carved panel, normalized to the page. */
  at: Pt;
  /** Affine transform in page inches. */
  matrix: [number, number, number, number, number, number];
  order: number;
}

export interface PageLayout {
  gutter: number;
  border: number;
  curve: number;
  /** White by default. Null means transparent. */
  gutterPaper?: string | null;
  /** Ink the trim and carry gutter borders all the way to it. */
  edgeBorder?: boolean;
  /**
   * How round the bends of drawn cuts are, 0–1 (the Layout desk's Smoothing). When set it
   * replaces `curve`; pages that never set it keep `curve`, so their panels don't move.
   */
  smooth?: number;
  panelTransforms?: PanelTransform[];
  cornerRadius?: number;
  panelCorners?: { at: Pt; radius: number }[];
  /** Reading order set by hand: a point inside each panel (0–1 of the page), first read first. */
  order?: Pt[];
}

export interface ModularGrid {
  columns: number[];
  rows: number[];
  gutter: number;
}

/** Print settings one page may set for itself; the rest are the book's. */
export type PagePrint = Partial<Pick<PrintSpec, 'bleed' | 'safe' | 'ditch'>>;

export interface Page {
  id: string;
  title?: string;
  /** What the art shows, in the author's words. Read aloud in exports (alt text) before the lettering. */
  alt?: string;
  /** Trim size in inches. */
  widthIn: number;
  heightIn: number;
  /** This page's own bleed, safe area or crop gap (a cover, a special page). Absent = the book's. */
  print?: PagePrint;
  cuts: Cut[];
  layout?: PageLayout;
  grid?: ModularGrid;
  /** Relative position within the trim so the mark survives resizing. */
  downbeat?: Pt;
  beats: Beat[];
  autoLetter?: boolean;
  /** Top of the stack first: Over panels, then panel groups, then Background. */
  groups: LayerGroup[];
  balloons: Letter[];
  /** Set text (type frames) for text-led pages: novels, picture books, poems. */
  texts?: TextFrame[];
  /** Placements of the artist mark (a signature or symbol), by asset key. */
  marks?: PageMark[];
  /** Paint selections kept by name, to bring back later. */
  savedSelections?: SavedSelection[];
  /** Normalized to page width/height; rays and construction grids remain derived. */
  perspective?: PerspectiveSetup;
  perspectivePanels?: { at: Pt; setup: PerspectiveSetup }[];
  state: Record<Stage, StageState>;
  updatedAt: number;
}

/** One placement of an artist mark: its centre and width in inches; the height follows the image. */
export interface PageMark {
  id: string;
  /** The book asset drawn here. */
  key: string;
  x: number;
  y: number;
  width: number;
  /** Hidden marks stay editable but are left out of the page and every export. */
  hidden?: boolean;
}

/** A frame of set text on the page. Position and size in inches; type sizes in points. */
export interface TextFrame {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  /** 'serif' | 'book' | 'sans' | 'mono' (system faces), or a bundled font id. */
  font: string;
  size: number;
  /** Line height as a multiple of the size. */
  leading: number;
  /** Letter spacing in thousandths of an em. */
  tracking: number;
  align: 'left' | 'center' | 'right' | 'justify';
  valign: 'top' | 'middle' | 'bottom';
  columns: number;
  /** Space between columns, inches. */
  gutter: number;
  /** First-line indent of each paragraph after the first, in ems. */
  indent: number;
  /** Space between paragraphs, in ems. */
  paraSpace: number;
  /** Drop cap height in lines (0 = none). */
  dropCap: number;
  caps: 'none' | 'all' | 'small';
  bold: boolean;
  italic: boolean;
  color: string;
  background: string | null;
  /** Inset of the text from the frame edge, inches. */
  padding: number;
  rotation?: number;
}

export type Binding = 'saddle' | 'perfect' | 'hardcover' | 'none' | 'web';
export type BlankPlace = 'end' | 'beforeBack' | 'afterCover';

/** How the book is printed (geom/printkinds.ts). The trim is the pages' own size. */
export interface PrintSpec {
  /** A print kind id, or 'custom'. */
  kind: string;
  /** Inches. */
  bleed: number;
  safe: number;
  /** Clear space between the trim (beyond any bleed) and the crop marks. */
  ditch: number;
  binding: Binding;
  /** Reads right to left (manga). */
  rtl: boolean;
  /** Where blank pages go when the page count needs them. */
  blanks: BlankPlace;
}

export interface BookAsset {
  key: string;
  name: string;
  width: number;
  height: number;
  /** The bin it is sorted into (absent = Unsorted). */
  bin?: string;
}

/** A balloon (with any joined balloons) kept in the Caption bins to reuse. */
export interface SavedBalloon {
  key: string;
  name: string;
  bin?: string;
  /** Lettering in points, as it was on its page; placement moves it to the drop point. */
  letters: Letter[];
}

export interface Publication {
  series?: string;
  volume?: string;
  chapter?: string;
}

/** Places a reader can support the comic from the published website. */
export const SUPPORT_KINDS = ['patreon', 'kofi', 'gumroad', 'discord', 'newsletter'] as const;
export type SupportKind = (typeof SUPPORT_KINDS)[number];

export interface SupportLink {
  kind: SupportKind;
  url: string;
  /** Card text (absent = the service's name). */
  label?: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  publication?: Publication;
  perspectivePresets?: PerspectivePreset[];
  /** Choices for the published website (Publish Kit). */
  web?: { support?: SupportLink[] };
  folderId?: string;
  /**
   * Pixels per inch of the layer bitmaps. A page's bitmaps are `round(widthIn * dpi)` ×
   * `round(heightIn * dpi)`.
   */
  dpi: number;
  /** Lettering house style (absent = DEFAULT_SHEET). */
  lettering?: LetterSheet;
  /** Print kind, bleed, safe area, binding (absent = US comic book defaults). */
  print?: PrintSpec;
  fixedGrid?: ModularGrid;
  /** Exact settings of every brush strokes in this book use, by `<brush id>~<hash>` (draw/brushes.ts). */
  brushes?: Record<string, BrushSettings>;
  assets?: BookAsset[];
  /** Asset bins in the order shown; a bin can be empty. */
  bins?: string[];
  /** Saved balloons for the Caption bins. */
  balloonKit?: { bins?: string[]; items: SavedBalloon[] };
  /** The creator's mark (signature, monogram, symbol): a key in `assets`, stored once. */
  artistMark?: string;
  pages: Page[];
  lastPageId?: string;
  lastStage: Stage;
  createdAt: number;
  updatedAt: number;
}

export const DEFAULT_TRIM = { widthIn: 6.625, heightIn: 10.187 };
export const DEFAULT_DPI = 300;

/** The size in pixels of a page's layer bitmaps. */
export function pagePixels(page: Pick<Page, 'widthIn' | 'heightIn'>, dpi: number): { width: number; height: number } {
  return { width: Math.max(1, Math.round(page.widthIn * dpi)), height: Math.max(1, Math.round(page.heightIn * dpi)) };
}

export function newId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function blankState(): Record<Stage, StageState> {
  return { script: 0, layout: 0, draw: 0, caption: 0, print: 0 };
}

export function newPage(now = Date.now()): Page {
  return { id: newId('pg'), ...DEFAULT_TRIM, cuts: [], beats: [], groups: baseGroups(), balloons: [], state: blankState(), updatedAt: now };
}

export function newBook(title: string, author = '', now = Date.now()): Book {
  const page = newPage(now);
  return { id: newId('bk'), title, author, dpi: DEFAULT_DPI, pages: [page], lastPageId: page.id, lastStage: 'script', createdAt: now, updatedAt: now };
}

// ---------------------------------------------------------------------------------------------
// Lookups

export function allLayers(page: Page): Layer[] {
  return page.groups.flatMap((g) => g.layers);
}

/** Every tone area a screentone layer holds, bottom to top (empty for other layers). */
export function tonesOf(layer: Pick<Layer, 'screenTone' | 'moreTones'>): ScreenTone[] {
  return layer.screenTone ? [layer.screenTone, ...(layer.moreTones ?? [])] : [];
}

/** Store a list of tone areas on a layer: the first as `screenTone`, the rest as `moreTones`. */
export function setTones(layer: Pick<Layer, 'screenTone' | 'moreTones'>, tones: ScreenTone[]): void {
  const [first, ...rest] = tones;
  if (first) layer.screenTone = first; else delete layer.screenTone;
  if (rest.length) layer.moreTones = rest; else delete layer.moreTones;
}

/** The most tone areas one layer may hold. */
export const MAX_TONES_PER_LAYER = 64;

export function findLayer(page: Page, id: string): { group: LayerGroup; layer: Layer } | null {
  for (const group of page.groups) {
    const layer = group.layers.find((l) => l.id === id);
    if (layer) return { group, layer };
  }
  return null;
}

export function groupOf(page: Page, kind: 'background' | 'over' | 'gutter'): LayerGroup {
  let g = page.groups.find((x) => x.kind === kind);
  if (!g) {
    g = newGroup(kind);
    if (kind === 'over') page.groups.unshift(g);
    else if (kind === 'gutter') page.groups.splice(page.groups[0]?.kind === 'over' ? 1 : 0, 0, g);
    else page.groups.push(g);
  }
  return g;
}

/** Every stroke of a type on the page (counts, preflight). */
export function strokesOfType(page: Page, type: LayerType): Stroke[] {
  return allLayers(page).filter((l) => l.type === type).flatMap((l) => l.strokes);
}
