import { h } from './dom';

/**
 * Small drawings of what each export makes, for the Easy export cards. Original vector studies
 * drawn here (no image files): a page with panels, a folded booklet, a phone scroll and so on.
 * All markup is static; nothing comes from the user.
 */
export type ExportArtKind = 'pdf' | 'image' | 'print' | 'drawing' | 'publishing' | 'scroll' | 'website' | 'cbz' | 'backup';
/** Home's Start something cards use the same drawings and style. */
export type StartArtKind = 'newBook' | 'newScroll' | 'newStrip' | 'starter';

const PAPER = '#f7f2e8', INK = '#2b2a2e', RED = '#c4523d', TEAL = '#4f8a8b', GOLD = '#d9a441', SOFT = '#b9b1a2';

/** A comic page at (x, y), w × h, with three panels and a balloon. */
const page = (x: number, y: number, w: number, hgt: number, tint = TEAL) => {
  const g = 3, top = hgt * 0.42;
  return `<g transform="translate(${x} ${y})"><rect width="${w}" height="${hgt}" rx="2" fill="${PAPER}" stroke="${INK}" stroke-width="1.5"/>`
    + `<rect x="${g + 2}" y="${g + 2}" width="${w - 2 * g - 4}" height="${top - g - 2}" fill="${tint}" opacity=".85"/>`
    + `<rect x="${g + 2}" y="${top + g}" width="${(w - 3 * g - 4) / 2}" height="${hgt - top - 2 * g - 2}" fill="${GOLD}" opacity=".8"/>`
    + `<rect x="${g + 2 + (w - 3 * g - 4) / 2 + g}" y="${top + g}" width="${(w - 3 * g - 4) / 2}" height="${hgt - top - 2 * g - 2}" fill="${RED}" opacity=".75"/>`
    + `<ellipse cx="${w * 0.66}" cy="${top * 0.42}" rx="${w * 0.17}" ry="${top * 0.2}" fill="${PAPER}" stroke="${INK}" stroke-width="1"/></g>`;
};

const DRAW: Record<ExportArtKind, [string, string]> = {
  // one PDF: two pages fanned, a PDF tab on the front one
  pdf: ['#2f3440', page(78, 16, 62, 92, RED) + page(98, 22, 62, 92)
    + `<rect x="132" y="86" width="40" height="18" rx="3" fill="${RED}"/><text x="152" y="99" text-anchor="middle" font-family="sans-serif" font-size="11" font-weight="700" fill="${PAPER}">PDF</text>`],
  // one picture, shared: a page and a share arrow
  image: ['#33403f', page(70, 18, 64, 94)
    + `<g fill="none" stroke="${PAPER}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M152 78v-28h22"/><path d="M166 42l8 8-8 8"/><path d="M152 92h30"/></g>`],
  // print: a page inside crop marks, bleed dashed
  print: ['#3a3430', `<rect x="84" y="14" width="72" height="102" fill="none" stroke="${RED}" stroke-width="1.2" stroke-dasharray="4 3"/>` + page(90, 20, 60, 90)
    + `<g stroke="${PAPER}" stroke-width="1.6" stroke-linecap="round"><path d="M70 20h12M90 6v10M158 20h12M150 6v10M70 110h12M90 114v10M158 110h12M150 114v10"/></g>`],
  // layered PSD: three sheets offset, a brush across the top one
  drawing: ['#2c3340', `<g stroke="${INK}" stroke-width="1.2"><rect x="96" y="12" width="66" height="88" rx="3" fill="${SOFT}"/><rect x="86" y="22" width="66" height="88" rx="3" fill="#d8d0c0"/></g>` + page(76, 32, 66, 88)
    + `<path d="M150 104l34-40" stroke="${GOLD}" stroke-width="5" stroke-linecap="round"/><path d="M184 64l6-7" stroke="${PAPER}" stroke-width="3" stroke-linecap="round"/>`],
  // publishing ZIP: pages going into an open box
  publishing: ['#303a35', page(82, 10, 44, 62, RED) + page(114, 14, 44, 62)
    + `<path d="M64 70h112l-10 48H74Z" fill="${GOLD}" stroke="${INK}" stroke-width="1.5"/><path d="M64 70l-8-12h40l8 12M176 70l8-12h-40l-8 12" fill="#e7bb5e" stroke="${INK}" stroke-width="1.5"/><path d="M120 76v36" stroke="${INK}" stroke-width="2" stroke-dasharray="3 3"/>`],
  // vertical comic: a phone with stacked panels and a scroll arrow
  scroll: ['#2e2f3d', `<rect x="92" y="6" width="56" height="118" rx="9" fill="${INK}"/><rect x="97" y="16" width="46" height="98" rx="2" fill="${PAPER}"/>`
    + `<rect x="100" y="19" width="40" height="26" fill="${TEAL}" opacity=".85"/><rect x="100" y="51" width="40" height="30" fill="${GOLD}" opacity=".8"/><rect x="100" y="87" width="40" height="24" fill="${RED}" opacity=".75"/>`
    + `<g fill="none" stroke="${PAPER}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M168 36v58"/><path d="M160 86l8 9 8-9"/></g>`],
  // website: a browser window with a page and turn arrows
  website: ['#2b3a44', `<rect x="40" y="14" width="160" height="104" rx="6" fill="#e8e2d6" stroke="${INK}" stroke-width="1.5"/><path d="M40 30h160" stroke="${INK}" stroke-width="1.5"/>`
    + `<circle cx="50" cy="22" r="3" fill="${RED}"/><circle cx="60" cy="22" r="3" fill="${GOLD}"/><circle cx="70" cy="22" r="3" fill="${TEAL}"/><rect x="82" y="18" width="100" height="8" rx="4" fill="${PAPER}"/>`
    + page(98, 36, 44, 76) + `<g fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M80 66l-8 8 8 8M160 66l8 8-8 8"/></g>`],
  // comic archive: a tablet reader with a page and a shelf of issues
  cbz: ['#3b3140', `<rect x="58" y="10" width="86" height="112" rx="8" fill="${INK}"/>` + page(66, 18, 70, 96)
    + `<g stroke="${INK}" stroke-width="1.2"><rect x="156" y="52" width="12" height="66" fill="${RED}"/><rect x="170" y="46" width="12" height="72" fill="${TEAL}"/><rect x="184" y="56" width="12" height="62" fill="${GOLD}"/></g>`],
  // editable backup: the book file with a check mark
  backup: ['#2f3a33', `<path d="M86 12h52l22 22v82H86Z" fill="${PAPER}" stroke="${INK}" stroke-width="1.5"/><path d="M138 12v22h22" fill="#e1d9ca" stroke="${INK}" stroke-width="1.5"/>`
    + `<path d="M98 44h34M98 54h48M98 64h40" stroke="${SOFT}" stroke-width="4" stroke-linecap="round"/><circle cx="150" cy="96" r="20" fill="${TEAL}" stroke="${PAPER}" stroke-width="2"/><path d="M140 96l7 7 13-14" fill="none" stroke="${PAPER}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`],
};

/** A plus badge: "something new". */
const plus = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="15" fill="${GOLD}" stroke="${PAPER}" stroke-width="2"/><path d="M${x - 7} ${y}h14M${x} ${y - 7}v14" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;

const START: Record<StartArtKind, [string, string]> = {
  // new book: a blank page with pencilled panel lines and script lines beside it
  newBook: ['#2f3440', `<rect x="72" y="12" width="74" height="106" rx="2" fill="${PAPER}" stroke="${INK}" stroke-width="1.5"/>`
    + `<g fill="none" stroke="${SOFT}" stroke-width="1.6" stroke-dasharray="4 3"><path d="M78 56h62M110 56v56"/><rect x="78" y="18" width="62" height="94"/></g>`
    + `<path d="M48 40h16M44 50h20M48 60h16" stroke="${SOFT}" stroke-width="3" stroke-linecap="round"/>` + plus(150, 104)],
  // new vertical comic: a phone with one panel drawn and room to scroll on
  newScroll: ['#2e2f3d', `<rect x="92" y="6" width="56" height="118" rx="9" fill="${INK}"/><rect x="97" y="16" width="46" height="98" rx="2" fill="${PAPER}"/>`
    + `<rect x="100" y="19" width="40" height="30" fill="${TEAL}" opacity=".85"/><g fill="none" stroke="${SOFT}" stroke-width="1.5" stroke-dasharray="4 3"><rect x="100" y="55" width="40" height="26"/><rect x="100" y="87" width="40" height="24"/></g>`
    + plus(160, 104)],
  // comic strip: three panels in a row, the last one still empty
  newStrip: ['#3a3430', `<rect x="24" y="38" width="192" height="58" rx="2" fill="${PAPER}" stroke="${INK}" stroke-width="1.5"/>`
    + `<rect x="30" y="44" width="56" height="46" fill="${TEAL}" opacity=".85"/><rect x="92" y="44" width="56" height="46" fill="${GOLD}" opacity=".8"/>`
    + `<rect x="154" y="44" width="56" height="46" fill="none" stroke="${SOFT}" stroke-width="1.5" stroke-dasharray="4 3"/>`
    + `<ellipse cx="62" cy="56" rx="14" ry="7" fill="${PAPER}" stroke="${INK}" stroke-width="1"/>` + plus(204, 96)],
  // starter comic: a finished page, a speed line and a train-red panel, with an open-book badge
  starter: ['#33403f', page(70, 14, 70, 102, RED) + `<g stroke="${PAPER}" stroke-width="2" stroke-linecap="round" opacity=".9"><path d="M78 30h22M80 38h30M78 46h18"/></g>`
    + `<g transform="translate(150 82)"><circle r="18" fill="${TEAL}" stroke="${PAPER}" stroke-width="2"/><path d="M-10 -6c4-2 8-2 10 1v13c-2-3-6-3-10-1ZM10 -6c-4-2-8-2-10 1v13c2-3 6-3 10-1Z" fill="${PAPER}" stroke="${INK}" stroke-width="1"/></g>`],
};

/** The card picture for one export: a 240 × 130 drawing, decorative (the card carries the name). */
export function exportArt(kind: ExportArtKind | StartArtKind): HTMLElement {
  const [bg, body] = kind in DRAW ? DRAW[kind as ExportArtKind] : START[kind as StartArtKind];
  // the strip is wider or narrower than the drawing: its own colour fills the sides
  const wrap = h('span', { class: 'export-art', 'aria-hidden': 'true', style: `background:${bg}` });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 240 130');
  svg.setAttribute('focusable', 'false');
  svg.innerHTML = `<rect width="240" height="130" fill="${bg}"/>${body}`;
  wrap.append(svg);
  return wrap;
}

export const EXPORT_ART_KINDS = Object.keys(DRAW) as ExportArtKind[];
export const START_ART_KINDS = Object.keys(START) as StartArtKind[];
