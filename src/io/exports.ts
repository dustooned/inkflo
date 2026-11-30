import type { Studio } from '../app/studio';
import { PT, sheetOf, type Book, type Layer, type LayerGroup, type LayerType, type Page } from '../doc/model';
import { bookFileStem, pageFileStem } from './publication';
import { centreIn } from '../geom/lettering';
import type { PageArt } from '../draw/residency';
import { writeZip, type ZipFile } from '../engine/io/zip';
import { derivePanels, layoutOf, panelAt, panelStack } from '../geom/carve';
import { groupPanels } from '../geom/groups';
import { captionWithLocalTails, paintBalloonGroup, sizePt, toPx } from '../render/caption';
import { captionGroups, groupWords } from '../geom/captiongroup';
import { lettersReady } from '../render/fonts';
import { applyPanelTransform, COLORS, drawGutters, gutterBandPath, layerLooks, paintLayerLook, inGutterBands, paintPlacedFrame, placedPanelPath, renderPage, roundCorners } from '../render/page';
import { assetKey } from './capture';
import { encodePng, makeCanvas } from './canvasops';
import { artworkProject, DEFAULT_MOTION, motionProject, twoDopeCaption, type ArtworkLayer, type LayerArt, type MotionOptions, type MotionPage } from './to2dope';

export type Progress = (message: string) => void;

const yieldToUi = () => new Promise((r) => setTimeout(r, 0));

/** Pages' art in memory for the duration of an export. */
export async function withPages<T>(studio: Studio, fn: (get: (p: Page) => PageArt) => Promise<T>): Promise<T> {
  const book = studio.book!;
  const arts = book.pages.map((p) => studio.ensureArt(p));
  try {
    for (const a of arts) await studio.residency.pin(a);
    return await fn((p) => studio.ensureArt(p));
  } finally {
    for (const a of arts) studio.residency.unpin(a);
  }
}

function clear(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const g = c.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, c.width, c.height);
  return g;
}

/** Layer types that go on a 2Dope drawing's Fill plane (under the line); the rest go on Line. */
const FILL_TYPES = new Set<LayerType>(['colour', 'tone']);

/** Draw a group's printing, visible layers that pass `pick`, bottom to top, page-sized. */
function paintLayers(g: CanvasRenderingContext2D, group: LayerGroup, art: PageArt, W: number, H: number, scale: number, pick: (l: Layer) => boolean): void {
  if (!group.visible) return;
  for (let i = group.layers.length - 1; i >= 0; i--) {
    const l = group.layers[i]!;
    if (!l.visible || !l.prints || !pick(l)) continue;
    // the same painter the page uses: tone, outline and Show as tone
    paintLayerLook(g, l, group, art, W, H, scale, l.opacity * group.opacity);
  }
  g.globalAlpha = 1;
}

function isBlankCanvas(c: HTMLCanvasElement): boolean {
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i]) return false;
  return true;
}

/** Erase the gutter bands (inside the current clip). */
function cutBands(g: CanvasRenderingContext2D, page: Page, s: number): void {
  const { gutter } = layoutOf(page);
  if (!gutter) return;
  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = gutter * s;
  g.strokeStyle = '#000';
  g.stroke(gutterBandPath(page, s));
  g.restore();
}

/** A balloon's layer name: the speaker and the start of the line. */
function balloonName(page: Page, i: number): string {
  const b = page.balloons[i]!;
  const beat = b.src ? page.beats.find((x) => x.id === b.src!.beat) : null;
  const raw = beat?.lines[b.src!.line] ?? '';
  const who = /^\s*([^:]{1,30}):/.exec(raw)?.[1]?.trim();
  const t = b.cap.text;
  const text = t.length > 24 ? `${t.slice(0, 24)}…` : t;
  return who ? `${who}: ${text}` : b.cap.style === 'sfx' ? `SFX: ${text}` : text || `Balloon ${i + 1}`;
}

/**
 * The motion comic as a `.2dope` project zip: page comps with a layer per panel and balloon, and
 * a camera that reads the book panel by panel. Opens in 2Dope (File → Open) as a scene.
 */
export async function exportMotionComic(studio: Studio, opt: MotionOptions = DEFAULT_MOTION, progress: Progress = () => {}): Promise<Blob> {
  const book = studio.book!;
  const { pages, assets, W, H } = await motionPages(studio, opt, progress, () => true);
  progress('Writing the 2Dope project…');
  const project = motionProject(book.title, pages, { width: W, height: H }, opt);
  return dopeZip(project, assets);
}

function dopeZip(project: object, assets: Map<string, Uint8Array>): Blob {
  const files: ZipFile[] = [{ name: 'project.json', data: new TextEncoder().encode(JSON.stringify(project, null, 1)) }];
  for (const [name, data] of assets) files.push({ name, data });
  return new Blob([writeZip(files) as BlobPart], { type: 'application/zip' });
}

/** The motion comic's pages (those `pick` keeps), rendered, with their PNG assets. */
async function motionPages(studio: Studio, opt: MotionOptions, progress: Progress, pick: (index: number) => boolean): Promise<{ pages: MotionPage[]; assets: Map<string, Uint8Array>; W: number; H: number }> {
  const book = studio.book!;
  const first = book.pages.find((_, i) => pick(i)) ?? book.pages[0]!;
  const W = Math.round(first.widthIn * opt.dpi) & ~1;
  const H = Math.round(first.heightIn * opt.dpi) & ~1;
  const line = makeCanvas(W, H);
  const fill = makeCanvas(W, H);
  const assets = new Map<string, Uint8Array>();
  const store = async (c: HTMLCanvasElement): Promise<string | null> => {
    if (isBlankCanvas(c)) return null;
    const bytes = await encodePng(c);
    const key = assetKey(bytes);
    assets.set(key, bytes);
    return key;
  };

  const sheet = sheetOf(book);
  await lettersReady(book.pages.flatMap((p) => p.balloons.map((l) => l.cap)));
  const pages: MotionPage[] = await withPages(studio, async (artOf) => {
    const out: MotionPage[] = [];
    for (const [pi, page] of book.pages.entries()) {
      if (!pick(pi)) continue;
      progress(`Page ${pi + 1} of ${book.pages.length}…`);
      await yieldToUi();
      const art = artOf(page);
      const s = W / page.widthIn;
      const panels = derivePanels(page);
      // paper
      const pg = clear(fill);
      const gutterPaper = layoutOf(page).gutterPaper;
      if (gutterPaper !== null) {
        pg.fillStyle = gutterPaper ?? COLORS.gutter;
        pg.fillRect(0, 0, W, H);
      }
      // gutter art (borderless pages) belongs to the paper: outside the panels, under them all
      for (const grp of page.groups.filter((x) => x.kind === 'gutter')) {
        if (grp.mask) inGutterBands(pg, page, s, W, H, (o) => paintLayers(o, grp, art, W, H, s, () => true));
        else paintLayers(pg, grp, art, W, H, s, () => true);
      }
      const paper: LayerArt = { line: null, fill: await store(fill) };
      // panels: Background art plus the panel's own groups, clipped to the panel
      const owners = groupPanels(page, panels);
      const bg = page.groups.filter((g) => g.kind === 'background');
      const panelArt: MotionPage['panels'] = [];
      const inFront = panelStack(panels).filter((p) => p.transform).reverse();
      for (const p of [...inFront, ...panels.filter((p) => !p.transform)]) {
        const path = placedPanelPath(page, p, s);
        const mine = page.groups.filter((g) => g.kind === 'panel' && owners.get(g.id) === p);
        const f = clear(fill);
        f.save();
        f.clip(path);
        f.fillStyle = COLORS.panel;
        f.fill(path);
        if (!p.transform) for (const g of bg) paintLayers(f, g, art, W, H, s, (l) => FILL_TYPES.has(l.type) && !l.overFrame);
        f.save(); applyPanelTransform(f, p, s);
        for (const g of mine) paintLayers(f, g, art, W, H, s, (l) => FILL_TYPES.has(l.type) && !l.overFrame);
        f.restore();
        if (!p.transform) { cutBands(f, page, s); roundCorners(f, page, [p], s, null); }
        f.restore();
        const l = clear(line);
        l.save();
        l.clip(path);
        if (!p.transform) for (const g of bg) paintLayers(l, g, art, W, H, s, (x) => !FILL_TYPES.has(x.type) && !x.overFrame);
        l.save(); applyPanelTransform(l, p, s);
        for (const g of mine) paintLayers(l, g, art, W, H, s, (x) => !FILL_TYPES.has(x.type) && !x.overFrame);
        l.restore();
        if (!p.transform) { cutBands(l, page, s); drawGutters(l, page, s, { paper: false }); }
        l.restore();
        if (p.transform) paintPlacedFrame(l, page, p, s, 'ink');
        const beat = page.beats[p.index];
        panelArt.push({
          index: p.index,
          bbox: { x0: p.bbox.x0 * s, y0: p.bbox.y0 * s, x1: p.bbox.x1 * s, y1: p.bbox.y1 * s },
          art: { line: await store(line), fill: await store(fill) },
          ...(beat ? { beat: { desc: beat.desc, lines: beat.lines } } : {}),
          ...(beat?.transition ? { transition: beat.transition } : {}),
        });
        await yieldToUi();
      }
      // art over the frame: each panel group's over-frame layers, then the Over-panels group
      const extras: NonNullable<MotionPage['extras']> = [];
      for (const g of page.groups.filter((x) => x.kind === 'panel')) {
        if (!g.layers.some((x) => x.overFrame && x.prints && x.visible)) continue;
        const o = clear(line);
        const p = owners.get(g.id) ?? null;
        o.save(); if (p) applyPanelTransform(o, p, s);
        paintLayers(o, g, art, W, H, s, (x) => x.overFrame);
        o.restore();
        extras.push({ name: `${p ? `Panel ${p.index + 1}` : 'Panel'} · over frame`, panelIndex: p?.index ?? null, art: { line: await store(line), fill: null } });
        void o;
      }
      for (const g of page.groups.filter((x) => x.kind === 'over')) {
        if (!g.layers.some((x) => x.prints && x.visible)) continue;
        paintLayers(clear(line), g, art, W, H, s, () => true);
        extras.push({ name: 'Over panels', panelIndex: null, art: { line: await store(line), fill: null } });
      }
      // balloons
      const balloons: MotionPage['balloons'] = [];
      for (const group of captionGroups(page.balloons)) {
        const b = group[0]!;
        const base = { name: balloonName(page, page.balloons.indexOf(b)), panelIndex: panelAt(panels, centreIn(b))?.index ?? null, text: groupWords(group) };
        if (opt.captions === 'live' && group.length === 1) {
          // a live 2Dope caption, in the comp's pixels: editable and animatable in 2Dope
          const k = s / PT;
          const pixels = captionWithLocalTails(toPx(b.cap, k), b.rotation);
          const caption = twoDopeCaption(pixels as unknown as Record<string, unknown> & { size: string }, sizePt(b.cap, sheet) * k, H);
          balloons.push({ ...base, art: { line: null, fill: null }, caption, ...(b.rotation ? { rotation: { degrees: b.rotation, pivot: [pixels.x, pixels.y] } } : {}) });
        } else {
          paintBalloonGroup(clear(line), group, sheet, s, page.widthIn, page.heightIn);
          balloons.push({ ...base, art: { line: await store(line), fill: null } });
        }
      }
      out.push({ title: `Page ${pi + 1}`, paper, panels: panelArt, balloons, extras });
    }
    return out;
  });

  return { pages, assets, W, H };
}

/** The note a 2Dope drawing carries for inkflo looks that are baked into its pixels. */
function looksNote(layers: Layer[]): string | undefined {
  const looks = [...new Set(layers.flatMap(layerLooks))];
  return looks.length ? `From inkflo, baked into the picture: ${looks.join(', ')}` : undefined;
}

/**
 * One page as a 2Dope artwork: a layer per panel and balloon over the paper, no camera. It opens
 * in 2Dope as a project and goes straight into a shot from + Media, My Assets or a drop.
 */
export async function exportPageArtwork(studio: Studio, pageIndex: number, opt: MotionOptions = DEFAULT_MOTION, progress: Progress = () => {}): Promise<Blob> {
  const book = studio.book!;
  const page = book.pages[pageIndex];
  if (!page) throw new Error('That page is not in this book.');
  const { pages, assets, W, H } = await motionPages(studio, opt, progress, (i) => i === pageIndex);
  const mp = pages[0]!;
  const panels = derivePanels(page);
  const owners = groupPanels(page, panels);
  const bg = page.groups.filter((g) => g.kind === 'background').flatMap((g) => g.layers);
  const panelLayers = (index: number) => [...bg, ...page.groups.filter((g) => g.kind === 'panel' && owners.get(g.id)?.index === index).flatMap((g) => g.layers)].filter((l) => l.prints && l.visible);
  const layers: ArtworkLayer[] = [
    ...mp.balloons.map((b): ArtworkLayer => ({ name: b.name, art: b.art, dialogue: b.text, ...(b.caption ? { caption: b.caption } : {}), ...(b.rotation ? { rotation: b.rotation } : {}) })),
    ...(mp.extras ?? []).map((x): ArtworkLayer => ({ name: x.name, art: x.art })),
    ...mp.panels.map((p): ArtworkLayer => ({ name: `Panel ${p.index + 1}`, art: p.art, note: looksNote(panelLayers(p.index)), ...(p.beat?.desc ? { action: p.beat.desc } : {}), ...(p.beat?.lines.length ? { dialogue: p.beat.lines.join('\n') } : {}) })),
    { name: 'Paper', art: mp.paper, locked: true },
  ];
  progress('Writing the 2Dope artwork…');
  return dopeZip(artworkProject(`${book.title} · Page ${pageIndex + 1}`, layers, { width: W, height: H }, [0, 0], { fps: opt.fps, seconds: opt.panelHold }), assets);
}

/**
 * One panel as a 2Dope artwork the size of the panel: each of its printing inkflo layers (and the
 * page art under it) as its own 2Dope layer, Colour and Tone on the Fill plane, the rest on Line;
 * its balloons as live captions (or images); the border and the panel paper at the bottom.
 * Layer opacity stays live; looks such as Outline and Show as tone are baked in and named on
 * the drawing's note.
 */
export async function exportPanelArtwork(studio: Studio, pageIndex: number, panelIndex: number, opt: MotionOptions = DEFAULT_MOTION, progress: Progress = () => {}): Promise<Blob> {
  const book = studio.book!;
  const page = book.pages[pageIndex];
  if (!page) throw new Error('That page is not in this book.');
  const panels = derivePanels(page);
  const p = panels.find((x) => x.index === panelIndex);
  if (!p) throw new Error('That panel is not on this page.');
  const s = opt.dpi;
  const W = Math.round(page.widthIn * s), H = Math.round(page.heightIn * s);
  const x0 = Math.max(0, Math.floor(p.bbox.x0 * s)), y0 = Math.max(0, Math.floor(p.bbox.y0 * s));
  const cw = Math.max(2, Math.min(W, Math.ceil(p.bbox.x1 * s)) - x0) & ~1, ch = Math.max(2, Math.min(H, Math.ceil(p.bbox.y1 * s)) - y0) & ~1;
  const full = makeCanvas(W, H), crop = makeCanvas(cw, ch);
  const assets = new Map<string, Uint8Array>();
  const store = async (): Promise<string | null> => {
    const g = clear(crop);
    g.drawImage(full, x0, y0, cw, ch, 0, 0, cw, ch);
    if (isBlankCanvas(crop)) return null;
    const bytes = await encodePng(crop);
    const key = assetKey(bytes);
    assets.set(key, bytes);
    return key;
  };
  const sheet = sheetOf(book);
  await lettersReady(page.balloons.map((l) => l.cap));
  const art = studio.ensureArt(page);
  await studio.residency.pin(art);
  try {
    const path = placedPanelPath(page, p, s);
    const owners = groupPanels(page, panels);
    const mine = page.groups.filter((g) => g.kind === 'panel' && owners.get(g.id) === p);
    const layers: ArtworkLayer[] = [];
    // balloons whose centre is in this panel
    for (const group of captionGroups(page.balloons)) {
      const b = group[0]!;
      if (panelAt(panels, centreIn(b))?.index !== p.index) continue;
      const name = balloonName(page, page.balloons.indexOf(b)), text = groupWords(group);
      if (opt.captions === 'live' && group.length === 1) {
        const k = s / PT;
        const pixels = captionWithLocalTails(toPx(b.cap, k), b.rotation);
        const caption = twoDopeCaption(pixels as unknown as Record<string, unknown> & { size: string }, sizePt(b.cap, sheet) * k, ch);
        layers.push({ name, art: { line: null, fill: null }, dialogue: text, caption, ...(b.rotation ? { rotation: { degrees: b.rotation, pivot: [pixels.x, pixels.y] as [number, number] } } : {}) });
      } else {
        paintBalloonGroup(clear(full), group, sheet, s, page.widthIn, page.heightIn);
        layers.push({ name, art: { line: await store(), fill: null }, dialogue: text });
      }
    }
    // one inkflo layer → one 2Dope layer
    const one = async (l: Layer, grp: LayerGroup, label: string, clip: boolean, moved: boolean) => {
      const g = clear(full);
      g.save();
      if (clip) g.clip(path);
      if (moved) applyPanelTransform(g, p, s);
      paintLayerLook(g, l, grp, art, W, H, s, grp.opacity);
      g.restore();
      const key = await store();
      if (!key) return;
      const fillPlane = FILL_TYPES.has(l.type);
      layers.push({ name: label, art: { line: fillPlane ? null : key, fill: fillPlane ? key : null }, opacity: l.opacity, note: looksNote([l]) });
      await yieldToUi();
    };
    const printing = (l: Layer, grp: LayerGroup) => grp.visible && l.visible && l.prints;
    for (const grp of mine) for (const l of grp.layers) if (l.overFrame && printing(l, grp)) await one(l, grp, `${l.name} · over frame`, false, true);
    for (const grp of mine) for (const l of grp.layers) if (!l.overFrame && printing(l, grp)) await one(l, grp, l.name, grp.mask, true);
    if (!p.transform) for (const grp of page.groups.filter((x) => x.kind === 'background')) for (const l of grp.layers) if (!l.overFrame && printing(l, grp)) await one(l, grp, `Page · ${l.name}`, true, false);
    progress('Panel border and paper…');
    const bl = clear(full);
    if (p.transform) paintPlacedFrame(bl, page, p, s, 'ink');
    else { bl.save(); bl.clip(path); drawGutters(bl, page, s, { paper: false }); bl.restore(); }
    const border = await store();
    if (border) layers.push({ name: 'Panel border', art: { line: border, fill: null }, locked: true });
    const pp = clear(full);
    pp.fillStyle = COLORS.panel;
    pp.fill(path);
    layers.push({ name: 'Panel paper', art: { line: null, fill: await store() }, locked: true });
    const beat = page.beats[p.index];
    if (beat?.desc) layers[layers.length - 1]!.action = beat.desc;
    progress('Writing the 2Dope artwork…');
    return dopeZip(artworkProject(`${book.title} · Page ${pageIndex + 1} · Panel ${p.index + 1}`, layers, { width: cw, height: ch }, [x0, y0], { fps: opt.fps, seconds: opt.panelHold }), assets);
  } finally {
    studio.residency.unpin(art);
    full.width = full.height = crop.width = crop.height = 0;
  }
}

/** Every page rendered at the book's dpi as PNG bytes (pencil left out, as in print). */
async function pagePngs(studio: Studio, progress: Progress): Promise<Uint8Array[]> {
  const book = studio.book!;
  return withPages(studio, async (artOf) => {
    const out: Uint8Array[] = [];
    for (const [i, page] of book.pages.entries()) {
      progress(`Rendering page ${i + 1} of ${book.pages.length}…`);
      await yieldToUi();
      out.push(await renderPagePng(page, artOf(page), book.dpi, sheetOf(book)));
    }
    return out;
  });
}

export async function renderPagePng(page: Page, art: PageArt | null, dpi: number, sheet = sheetOf({})): Promise<Uint8Array> {
  const c = makeCanvas(Math.round(page.widthIn * dpi), Math.round(page.heightIn * dpi));
  await lettersReady(page.balloons.map((l) => l.cap));
  renderPage(c.getContext('2d')!, page, art, { scale: dpi, printOnly: true, sheet });
  return encodePng(c);
}

const pad = (n: number) => String(n).padStart(3, '0');

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function comicInfo(book: Book): string {
  const { series, volume, chapter } = book.publication ?? {};
  const publication = [
    series ? `  <Series>${xml(series)}</Series>` : '',
    chapter ? `  <Number>${xml(chapter)}</Number>` : '',
    volume && /^\d+$/.test(volume) && Number(volume) <= 2147483647 ? `  <Volume>${Number(volume)}</Volume>` : '',
  ].filter(Boolean);
  return `<?xml version="1.0" encoding="utf-8"?>
<ComicInfo xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <Title>${xml(book.title)}</Title>
${[...publication, `  <Writer>${xml(book.author)}</Writer>`].join('\n')}
  <PageCount>${book.pages.length}</PageCount>
  <Notes>Made with inkflo.</Notes>
  <Pages>
${book.pages.map((_, i) => `    <Page Image="${i}"${i === 0 ? ' Type="FrontCover"' : ''} />`).join('\n')}
  </Pages>
</ComicInfo>
`;
}

/** Comic archive: page PNGs plus ComicInfo.xml, read by comic readers. */
export async function exportCbz(studio: Studio, progress: Progress = () => {}): Promise<Blob> {
  const book = studio.book!;
  const pngs = await pagePngs(studio, progress);
  const files: ZipFile[] = pngs.map((data, i) => ({ name: `${pad(i + 1)}.png`, data }));
  files.push({ name: 'ComicInfo.xml', data: new TextEncoder().encode(comicInfo(book)) });
  return new Blob([writeZip(files) as BlobPart], { type: 'application/vnd.comicbook+zip' });
}

/** Plain page images in a zip. */
export async function exportPageImages(studio: Studio, progress: Progress = () => {}): Promise<Blob> {
  const book = studio.book!;
  const pngs = await pagePngs(studio, progress);
  const stem = bookFileStem(book);
  return new Blob([writeZip(pngs.map((data, i) => ({ name: `${pageFileStem(book.pages[i]!, i + 1, stem)}.png`, data }))) as BlobPart], { type: 'application/zip' });
}
