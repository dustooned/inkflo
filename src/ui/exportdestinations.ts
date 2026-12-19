/*
 * Where an export is going, what to check before it, and what to do with the file after.
 * Plain data and pure functions, so the Easy export screen stays a thin view over them.
 */
import type { Book, Page } from '../doc/model';
import type { Check } from '../geom/preflight';
import type { PrintMode } from '../io/printexport';

export type EasyExport = 'pdf' | 'image' | 'print' | 'drawing' | 'publishing' | 'scroll' | 'website' | 'cbz' | 'backup';

export type DestinationId = 'none' | 'class' | 'printshop' | 'pod' | 'booklet' | 'minizine' | 'webtoon' | 'social' | 'site' | 'reader' | 'layoutapp' | 'drawapp' | 'keep';

export interface Destination {
  id: DestinationId;
  name: string;
  /** The export it needs; `none` leaves the choice to the cards. */
  export?: EasyExport;
  print?: PrintMode;
  /** One line: why this export suits it. */
  hint: string;
}

export const DESTINATIONS: Destination[] = [
  { id: 'none', name: 'Not sure yet', hint: 'Pick a card below. Choosing a place here picks the right file for you.' },
  { id: 'class', name: 'Hand in for class', export: 'pdf', hint: 'One PDF of the whole book. It opens on any computer.' },
  { id: 'printshop', name: 'Print shop', export: 'print', print: 'shop', hint: 'A PDF with bleed and crop marks, the way print shops ask for it.' },
  { id: 'pod', name: 'Print-on-demand (KDP, IngramSpark, Lulu)', export: 'print', print: 'pod', hint: 'The interior file: pages with bleed and no marks.' },
  { id: 'booklet', name: 'Booklet on a home printer', export: 'print', print: 'booklet', hint: 'Pages in booklet order, two to a side, ready to fold and staple.' },
  { id: 'minizine', name: 'Mini-zine from one sheet', export: 'print', print: 'minizine', hint: 'Eight pages on one sheet, with fold and cut lines.' },
  { id: 'webtoon', name: 'Webtoon, Tapas or another scrolling site', export: 'scroll', hint: 'Numbered images in reading order, sized for phones.' },
  { id: 'social', name: 'Social media post', export: 'image', hint: 'One page as a finished image.' },
  { id: 'site', name: 'My own website', export: 'website', hint: 'A complete reader in a ZIP, to upload anywhere.' },
  { id: 'reader', name: 'Comic reader app', export: 'cbz', hint: 'A comic archive (CBZ) that reader apps open directly.' },
  { id: 'layoutapp', name: 'InDesign or Affinity', export: 'publishing', hint: 'A PDF, layered PSDs and the lettering text, for layout.' },
  { id: 'drawapp', name: 'Another drawing app', export: 'drawing', hint: 'A layered PSD, so you can keep drawing elsewhere.' },
  { id: 'keep', name: 'Keep a backup', export: 'backup', hint: 'The whole editable book in one file.' },
];

export const destinationById = (id: string): Destination => DESTINATIONS.find((d) => d.id === id) ?? DESTINATIONS[0]!;

/** Does this destination agree with the card and print mode that are chosen? */
export function destinationFits(d: Destination, kind: EasyExport, print: PrintMode): boolean {
  return d.id === 'none' || (d.export === kind && (d.print === undefined || d.print === print));
}

export interface ChecklistItem { level: 'ok' | 'warn' | 'info'; text: string }

/** Preflight warnings that also show up in screen exports (the rest only matter on paper). */
const SCREEN_WARN = /does not fit|No ink|not lettered|reading order|won't read|at risk/;
const SHOWN = 4;

/**
 * The short check list shown before an export: warnings from the pages it includes, worded per
 * page, plus what the destination itself asks for. Never blocks; it says what to look at.
 */
export function exportChecklist(book: Book, pages: number[], kind: EasyExport, dest: Destination, checks: (page: Page) => Check[], opts: { scrollWidth?: number } = {}): ChecklistItem[] {
  const paper = kind === 'print';
  const warns: string[] = [];
  if (kind !== 'backup') {
    for (const i of pages) {
      const page = book.pages[i];
      if (!page) continue;
      for (const c of checks(page)) {
        if (c.level !== 'warn' || (!paper && !SCREEN_WARN.test(c.text))) continue;
        warns.push(`Page ${i + 1}: ${c.text}`);
      }
    }
  }
  const items: ChecklistItem[] = warns.slice(0, SHOWN).map((text) => ({ level: 'warn', text }));
  if (warns.length > SHOWN) items.push({ level: 'warn', text: `And ${warns.length - SHOWN} more. Advanced lists them all.` });

  const first = book.pages[pages[0] ?? 0];
  if (dest.id === 'social' && first && first.heightIn / first.widthIn > 1.25) {
    items.push({ level: 'info', text: 'Tall pages may be cropped in feeds (most show up to 4:5 in full). Check how it looks after posting.' });
  }
  if (dest.id === 'webtoon' && opts.scrollWidth && opts.scrollWidth < 800) {
    items.push({ level: 'info', text: `Images are ${opts.scrollWidth} px wide; scrolling sites usually ask for 800 px or more.` });
  }
  if ((kind === 'website' || kind === 'cbz') && /^untitled\b/i.test(book.title.trim())) {
    items.push({ level: 'warn', text: 'The book is still called "Untitled". Readers will see that title.' });
  }
  if (!items.some((i) => i.level === 'warn')) items.unshift({ level: 'ok', text: kind === 'backup' ? 'Everything in the book is included.' : 'Nothing to fix.' });
  return items;
}

/** What to do with the file once it is downloaded. */
export function nextSteps(kind: EasyExport, dest: Destination, print: PrintMode): string[] {
  switch (dest.id) {
    case 'class': return ['Open the PDF once to check it.', 'Hand it in the way your class collects work.'];
    case 'social': return ['Post or send the image.', 'It is a finished picture, so keep the book file for any changes.'];
    case 'webtoon': return ['Unzip the file.', 'Upload the numbered images in order, as one episode.'];
    default: break;
  }
  switch (kind) {
    case 'pdf': return ['Open the PDF to check it, then share it.'];
    case 'image': return ['Post or send the image.'];
    case 'print':
      return print === 'shop' ? ['Send the PDF to the print shop.', 'Tell them the trim size, and that it has bleed and crop marks.']
        : print === 'pod' ? ['Upload it as the interior file.', 'Make the cover as its own file.']
        : print === 'booklet' ? ['Print double-sided, flipping on the short edge.', 'Fold the stack in half and staple the fold.']
        : ['Print it on one sheet.', 'Fold and cut along the lines, as the guide in the file shows.'];
    case 'drawing': return ['Open the PSD in your drawing app. Each layer is kept.'];
    case 'publishing': return ['Unzip the file.', 'Place the PDF or the PSDs in your layout app; the lettering text is in the folder.'];
    case 'scroll': return ['Unzip the file.', 'Upload the numbered images in order.'];
    case 'website': return ['Unzip the file.', 'Follow the instructions inside to put it online. Nothing is online yet.'];
    case 'cbz': return ['Open it in a comic reader app.'];
    case 'backup': return ['Keep it somewhere safe.', 'To open it later, use Import .inkflo on inkflo\'s Home screen.'];
  }
}
