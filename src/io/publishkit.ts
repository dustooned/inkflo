/**
 * The Publish Kit: a book as a static website in a zip. Pure (no canvas, no DOM): it takes
 * finished page images and returns the files. The reader never needs editing; everything it
 * shows comes from data/comic.js, which is plain JSON behind one assignment because browsers
 * will not fetch a local .json file when the folder is opened from disk.
 */
import { crc32, type ZipFile } from '../engine/io/zip';
import { SUPPORT_KINDS, type Publication, type SupportKind, type SupportLink } from '../doc/model';
import { publicationLabel } from './publication';

export const SUPPORT_NAMES: Record<SupportKind, string> = {
  patreon: 'Patreon',
  kofi: 'Ko-fi',
  gumroad: 'Gumroad',
  discord: 'Discord',
  newsletter: 'Newsletter',
};

export type ReaderMode = 'pages' | 'scroll';
export type Direction = 'ltr' | 'rtl';

export interface KitPage {
  data: Uint8Array;
  /** File extension, without the dot. */
  ext: string;
  width: number;
  height: number;
  alt: string;
}

export interface KitInput {
  title: string;
  author: string;
  publication?: Publication;
  mode: ReaderMode;
  direction: Direction;
  pages: KitPage[];
  support?: SupportLink[];
}

/** An https address a reader can safely be sent to, or a plain-language reason why not. */
export function checkSupportUrl(value: string): { url: string } | { error: string } {
  const text = value.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return { error: 'That is not a web address.' };
  }
  if (url.protocol !== 'https:') return { error: 'Use an address that starts with https://' };
  if (!url.hostname.includes('.') || url.username || url.password) return { error: 'That is not a web address.' };
  return { url: url.href };
}

/** The links that go in the kit: known kinds, one each, with a usable address. */
export function usableSupport(links: SupportLink[] | undefined): SupportLink[] {
  return SUPPORT_KINDS.flatMap((kind) => {
    const link = links?.find((l) => l.kind === kind);
    if (!link) return [];
    const checked = checkSupportUrl(link.url);
    return 'url' in checked ? [{ kind, url: checked.url, label: link.label?.trim() || undefined }] : [];
  });
}

/** What a screen reader hears for a page: its number, title and lettering. Never script notes. */
export function pageAlt(number: number, title: string | undefined, lettering: string[]): string {
  const words = lettering
    .map((t) => t.replace(/[*_]/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
  return [`Page ${number}${title ? `: ${title}` : ''}.`, words].filter(Boolean).join(' ');
}

const html = (value: string) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** `window.NAME = {json};` with `<` escaped so the text can never close a script element. */
export function dataScript(name: string, value: unknown): string {
  return `// Plain JSON after the "=". Safe to edit by hand: keep the quotes and commas.\nwindow.${name} = ${JSON.stringify(value, null, 2).replace(/</g, '\\u003c')};\n`;
}

const pad = (n: number) => String(n).padStart(3, '0');

const THEME = `/* inkflo Publish Kit theme. Change these values to restyle the site. */
:root {
  --bg: #efede8;
  --paper: #ffffff;
  --text: #1f2023;
  --soft: #62646b;
  --line: #d6d2c8;
  --accent: #8a6410;
  --font: system-ui, -apple-system, "Segoe UI", sans-serif;
  --column: 800px;
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #151618; --paper: #202226; --text: #ece9e2; --soft: #a5a29b; --line: #3a3c41; --accent: #e0b04a; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.5 var(--font); }
a { color: var(--accent); }
header, footer, .wrap { max-width: var(--column); margin: 0 auto; padding: 16px; }
h1 { margin: 0; font-size: 1.5rem; }
header p, footer p { margin: 0; color: var(--soft); }
main { margin: 0 auto; }
.pages { display: flex; justify-content: center; touch-action: pan-y pinch-zoom; }
.pages img { display: block; max-width: 100%; max-height: calc(100vh - 170px); width: auto; height: auto; background: var(--paper); cursor: pointer; }
.column { max-width: var(--column); background: var(--paper); }
.column img { display: block; width: 100%; height: auto; }
nav { display: flex; gap: 12px; align-items: center; justify-content: center; padding: 12px; }
button, .card { font: inherit; color: var(--text); background: var(--paper); border: 1px solid var(--line); border-radius: 8px; }
button { min-width: 96px; min-height: 44px; cursor: pointer; }
button:disabled { opacity: 0.4; cursor: default; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.card { display: block; padding: 14px 16px; margin: 10px 0; text-decoration: none; }
[hidden] { display: none !important; }
`;

/** The reader. Plain old JavaScript, no build step. Book text only ever goes in as text. */
const READER = String.raw`(function () {
  var comic = window.COMIC;
  var main = document.getElementById('reader');
  if (!comic || !comic.pages || !comic.pages.length) {
    main.textContent = 'This comic has no pages. Check that data/comic.js is in the folder.';
    return;
  }
  document.title = comic.title;
  document.getElementById('title').textContent = comic.title;
  document.getElementById('byline').textContent = [comic.series, comic.author].filter(Boolean).join(' · ');

  function image(page) {
    var img = document.createElement('img');
    img.src = page.file;
    img.width = page.width;
    img.height = page.height;
    img.alt = page.alt || '';
    return img;
  }

  var nav = document.querySelector('nav');
  if (comic.mode === 'scroll') {
    main.className = 'column';
    comic.pages.forEach(function (page, i) {
      var img = image(page);
      if (i > 0) img.loading = 'lazy';
      main.appendChild(img);
    });
    nav.hidden = true;
    return;
  }

  main.className = 'pages';
  var rtl = comic.direction === 'rtl';
  var count = comic.pages.length;
  var at = 0;
  var left = document.getElementById('left');
  var right = document.getElementById('right');
  var counter = document.getElementById('counter');
  var shown = image(comic.pages[0]);
  main.appendChild(shown);
  left.textContent = rtl ? '← Next' : '← Back';
  right.textContent = rtl ? 'Back →' : 'Next →';

  function show(n) {
    at = Math.max(0, Math.min(count - 1, n));
    var page = comic.pages[at];
    shown.src = page.file;
    shown.width = page.width;
    shown.height = page.height;
    shown.alt = page.alt || '';
    counter.textContent = (at + 1) + ' / ' + count;
    left.disabled = rtl ? at === count - 1 : at === 0;
    right.disabled = rtl ? at === 0 : at === count - 1;
    if (comic.pages[at + 1]) new Image().src = comic.pages[at + 1].file;
  }
  function go(n) {
    show(n);
    try { history.replaceState(null, '', '#p=' + (at + 1)); } catch (e) { /* some file:// viewers refuse */ }
    window.scrollTo(0, 0);
  }
  var goLeft = function () { go(at + (rtl ? 1 : -1)); };
  var goRight = function () { go(at + (rtl ? -1 : 1)); };
  function fromHash() {
    var m = /^#p=(\d+)$/.exec(location.hash);
    show(m ? Number(m[1]) - 1 : 0);
  }

  left.addEventListener('click', goLeft);
  right.addEventListener('click', goRight);
  document.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft') goLeft();
    else if (e.key === 'ArrowRight') goRight();
  });
  var start = null;
  var swiped = false;
  main.addEventListener('pointerdown', function (e) { start = { x: e.clientX, y: e.clientY }; swiped = false; });
  main.addEventListener('pointerup', function (e) {
    if (!start) return;
    var dx = e.clientX - start.x;
    var dy = e.clientY - start.y;
    start = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped = true;
      if (dx < 0) goRight(); else goLeft();
    }
  });
  shown.draggable = false;
  shown.addEventListener('click', function (e) {
    if (swiped) return;
    var box = shown.getBoundingClientRect();
    if (e.clientX < box.left + box.width / 2) goLeft(); else goRight();
  });
  window.addEventListener('hashchange', fromHash);
  fromHash();
})();`;

function indexPage(title: string, byline: string, support: boolean): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${html(title)}</title>
<link rel="stylesheet" href="theme/theme.css">
</head>
<body>
<header><h1 id="title">${html(title)}</h1><p id="byline">${html(byline)}</p></header>
<main id="reader" aria-label="Comic"><noscript><p class="wrap">Turn on JavaScript to read this comic.</p></noscript></main>
<nav aria-label="Pages"><button type="button" id="left">←</button><span id="counter" aria-live="polite"></span><button type="button" id="right">→</button></nav>
<footer>${support ? '<p><a href="support.html">Support this comic</a></p>' : ''}</footer>
<script src="data/comic.js"></script>
<script>
${READER}
</script>
</body>
</html>
`;
}

const SUPPORT_SCRIPT = String.raw`(function () {
  var list = document.getElementById('links');
  var names = window.SUPPORT_NAMES;
  (window.SUPPORT || []).forEach(function (link) {
    if (!/^https:\/\//i.test(link.url)) return;
    var a = document.createElement('a');
    a.className = 'card';
    a.href = link.url;
    a.rel = 'noopener';
    a.textContent = link.label || names[link.kind] || link.url;
    list.appendChild(a);
  });
})();`;

function supportPage(title: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Support ${html(title)}</title>
<link rel="stylesheet" href="theme/theme.css">
</head>
<body>
<header><h1>Support ${html(title)}</h1><p><a href="index.html">Back to the comic</a></p></header>
<main class="wrap" id="links"></main>
<script src="data/support.js"></script>
<script>
window.SUPPORT_NAMES = ${JSON.stringify(SUPPORT_NAMES)};
${SUPPORT_SCRIPT}
</script>
</body>
</html>
`;
}

function readMe(title: string): string {
  return `# ${title}

This folder is a complete website. Open \`index.html\` to read it on your computer.
Unzip it first: it will not work from inside the zip.

Before you publish: is every drawing, character and font yours, or used with permission?
Keep your \`.inkflo\` book file somewhere safe. It is the editable original; this site is not.

## Put it online with GitHub Pages (free GitHub account)

1. On github.com, create a new **public** repository.
2. Choose **Add file > Upload files** and drag in everything *inside* this folder.
   The browser takes files up to 25 MiB each. If it refuses a large batch, upload in
   groups of 100 files or fewer.
3. Commit the changes.
4. Open **Settings > Pages**. Under "Build and deployment" choose **Deploy from a branch**,
   pick \`main\` and \`/ (root)\`, and save.
5. After a few minutes the page shows your address.

## Or drag it onto a host

Netlify Drop (app.netlify.com/drop) and similar services take the whole folder.
Netlify deletes a dropped site after a short time unless you claim it with a free account.

Hosts change their limits and steps, so check their current help pages.
`;
}

const UPDATE = `# Updating your comic

1. Make your changes in inkflo and export a new website from the same book.
2. Replace the \`assets\` folder, \`data\` folder, \`index.html\` and \`support.html\` (if you
   have one) in your published copy.
3. Keep your own \`theme/theme.css\` if you changed it.

Each page image has a code in its name that changes when the page changes, so readers
get the new art instead of a stored old copy. Old images you no longer use can be deleted.

If you see a blank page or "no pages": check that \`data/comic.js\` was uploaded and that the
folder names are unchanged.
`;

/** Every file in the website, with relative paths only, so it works at any address. */
export function buildKit(input: KitInput): ZipFile[] {
  if (!input.pages.length) throw new Error('Choose at least one page.');
  const encoder = new TextEncoder();
  const text = (name: string, body: string): ZipFile => ({ name, data: encoder.encode(body) });
  const series = publicationLabel(input.publication);
  const support = usableSupport(input.support);
  const images: ZipFile[] = input.pages.map((p, i) => ({
    name: `assets/pages/${pad(i + 1)}-${crc32(p.data).toString(16).padStart(8, '0')}.${p.ext}`,
    data: p.data,
  }));
  const comic = {
    title: input.title,
    author: input.author,
    series,
    mode: input.mode,
    direction: input.direction,
    pages: input.pages.map((p, i) => ({ file: images[i]!.name, width: p.width, height: p.height, alt: p.alt })),
  };
  return [
    text('index.html', indexPage(input.title, [series, input.author].filter(Boolean).join(' · '), support.length > 0)),
    ...(support.length ? [text('support.html', supportPage(input.title)), text('data/support.js', dataScript('SUPPORT', support))] : []),
    text('data/comic.js', dataScript('COMIC', comic)),
    text('theme/theme.css', THEME),
    text('README-PUBLISH.md', readMe(input.title)),
    text('UPDATE.md', UPDATE),
    // tells GitHub Pages to serve the folder as it is
    text('.nojekyll', ''),
    ...images,
  ];
}
