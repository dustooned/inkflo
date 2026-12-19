import { icon } from './icons';
import type { Studio } from '../app/studio';
import { sheetOf, STAGES, type Page } from '../doc/model';
import { renderThumb } from '../render/page';
import { openExport } from './exportdialog';
import { askText, confirmDialog, h, toast } from './dom';
import { closePopover, displayButton, popover } from './popover';
import { spreadButton } from './spread';
import { openReview } from './review';
import { applyPageTemplate } from '../geom/pagetemplates';
import { openPageTemplates } from './pagetemplates';
import { openPageImport } from './pageimport';
import { openBookAssets } from './bookassets';
import { confirmDeleteBook, openBookDetails } from './bookdetails';
import { publicationLabel } from '../io/publication';

const STAGE_LABEL: Record<string, string> = { script: 'Script', layout: 'Layout', draw: 'Draw', caption: 'Caption', print: 'Print' };

/** Book: the pages as a grid with stage dots; Continue opens the desk you left. */
export async function renderBook(root: HTMLElement, studio: Studio, id: string, go: (hash: string) => void): Promise<() => void> {
  const book = await studio.openBook(id);
  const deskOf = (p: Page) => `#desk/${book.id}/${p.id}/${book.lastPageId === p.id ? book.lastStage : 'script'}`;

  const grid = h('div', { class: 'books pages' });
  const thumbs = new Map<string, HTMLCanvasElement>();
  const draw = () => {
    grid.replaceChildren(
      ...book.pages.map((p, i) => {
        const label = `Page ${i + 1}${p.title ? ` · ${p.title}` : ''}`;
        const c = thumbs.get(p.id) ?? document.createElement('canvas');
        thumbs.set(p.id, c);
        const a = studio.art.get(p.id) ?? null;
        renderThumb(p, a && !a.parked ? a : null, 320, c, sheetOf(book));
        return h('div', { class: 'card pagecard' },
          h('button', { class: 'sheet', type: 'button', 'aria-label': `Open ${label}`, onclick: () => go(deskOf(p)) }, c),
          p.title ? h('small', { class: 'page-title' }, p.title) : null,
          h('div', { class: 'foot' },
            h('span', { class: 'num' }, String(i + 1).padStart(2, '0')),
            h('span', { class: 'acts' },
              h('button', { type: 'button', title: 'Move earlier', 'aria-label': `Move page ${i + 1} earlier`, disabled: i === 0, onclick: () => studio.movePage(p, i - 1) }, '◀'),
              h('button', { type: 'button', title: 'Move later', 'aria-label': `Move page ${i + 1} later`, disabled: i === book.pages.length - 1, onclick: () => studio.movePage(p, i + 1) }, '▶'),
              h('button', { type: 'button', title: 'Rename page', 'aria-label': `Rename page ${i + 1}`,
                onclick: async () => {
                  const title = (await askText('Rename page', 'Page title', p.title ?? '', 'Save title', true))?.slice(0, 120).trim();
                  if (title !== undefined && title !== (p.title ?? '')) studio.editPage(p, 'Rename page', ['title'], (next) => { next.title = title || undefined; });
                } }, '✎'),
              h('button', { type: 'button', title: 'Describe the art for screen readers (alt text in exports)', 'aria-label': `Alt text for page ${i + 1}${p.alt ? ' (written)' : ' (not written)'}`,
                onclick: async () => {
                  const alt = (await askText('Describe the art', 'What the page shows, in a sentence or two', p.alt ?? '', 'Save description', true))?.slice(0, 500).trim();
                  if (alt !== undefined && alt !== (p.alt ?? '')) studio.editPage(p, 'Describe page', ['alt'], (next) => { next.alt = alt || undefined; });
                } }, p.alt ? 'Alt ✓' : 'Alt'),
              h('button', { type: 'button', title: 'Delete page', 'aria-label': `Delete page ${i + 1}`, disabled: book.pages.length < 2,
                onclick: async () => { if (await confirmDialog('Delete page?', `Page ${i + 1} and its art go away. Undo brings them back.`, 'Delete')) studio.deletePage(p); } }, '✕')),
            h('span', { class: 'dots stage-chips', role: 'img', 'aria-label': STAGES.map((s) => `${STAGE_LABEL[s]} ${['to do', 'in progress', 'done'][p.state[s]]}`).join(', ') },
              STAGES.map((s) => h('i', { class: ['', 'wip', 'done'][p.state[s]] ?? '' }, STAGE_LABEL[s]![0]!)))));
      }),
      h('div', { class: 'new-page-card' },
        h('button', { class: 'card new pagecard', type: 'button', onclick: () => { const p = studio.addPage(); go(`#desk/${book.id}/${p.id}/script`); } },
          h('div', { class: 'sheet', 'aria-hidden': 'true' }, icon('plus', 28)), h('h3', {}, 'New page')),
        h('button', { class: 'btn', type: 'button', onclick: () => openPageTemplates(book.pages.at(-1)!, (template) => {
          const p = studio.addPage(undefined, (next) => applyPageTemplate(next, template));
          go(`#desk/${book.id}/${p.id}/layout`);
        }, false) }, 'From template'),
        h('button', { class: 'btn', type: 'button', title: 'Add pages from a PDF, PSD or images', onclick: () => openPageImport(studio, { at: book.pages.length, done: ({ bookId, firstPageId }) => go(`#desk/${bookId}/${firstPageId}/draw`) }) }, 'Import pages')),
    );
  };

  const titleEl = h('span', { class: 'title' }, book.title);
  const metaEl = h('span', { class: 'meta' });
  const save = h('span', { class: 'save', 'aria-live': 'polite' });
  const status = () => {
    titleEl.textContent = book.title;
    metaEl.textContent = [publicationLabel(book.publication), `${book.pages.length} ${book.pages.length === 1 ? 'page' : 'pages'} · ${book.dpi} dpi`].filter(Boolean).join(' · ');
    save.dataset.state = studio.saveState;
    save.textContent = { idle: '', dirty: 'Unsaved', saving: 'Saving…', saved: 'Saved', error: `Not saved: ${studio.saver.error ?? ''}` }[studio.saveState];
  };
  const last = book.pages.find((p) => p.id === book.lastPageId) ?? book.pages[0]!;

  function bookMenu(): HTMLElement {
    const b = h('button', { class: 'icon', type: 'button', 'aria-label': 'Book actions', title: 'Book actions', 'aria-haspopup': 'menu' }, '⋯');
    b.addEventListener('click', () => {
      const item = (label: string, run: () => void, danger = false) => h('button', { class: 'item' + (danger ? ' danger' : ''), type: 'button', role: 'menuitem', onclick: () => { closePopover(); run(); } }, label);
      popover(b, h('div', { class: 'chrome-menu', role: 'menu', 'aria-label': 'Book actions' },
        item(`Delete book (${book.pages.length} page${book.pages.length === 1 ? '' : 's'})…`, async () => {
          if (!await confirmDeleteBook(book.title, book.pages.length)) return;
          try {
            await studio.deleteBook(book.id);
            go('#home');
          } catch (error) { toast(error instanceof Error ? error.message : String(error), 5000); }
        }, true)), 'below', 'Book actions');
    });
    return b;
  }
  root.replaceChildren(
    h('div', { class: 'screen' },
      h('header', { class: 'bar' },
        h('button', { class: 'icon', type: 'button', 'aria-label': 'Back to library', onclick: () => {
          const folder = studio.saver.meta?.folder;
          go(folder ? `#home/${folder}` : '#home');
        } }, '←'),
        h('div', {}, titleEl, h('div', {}, metaEl)),
        bookMenu(),
        h('span', { class: 'spacer' }),
        save,
        displayButton(),
        h('button', { class: 'btn', type: 'button', onclick: () => openBookDetails(book, (details) => studio.editBookDetails(details)) }, 'Details'),
        h('button', { class: 'btn', type: 'button', onclick: () => openBookAssets(studio) }, 'Assets'),
        h('button', { class: 'icon', type: 'button', 'aria-label': 'Undo', title: 'Undo', onclick: () => studio.undo() }, '↶'),
        h('button', { class: 'icon', type: 'button', 'aria-label': 'Redo', title: 'Redo', onclick: () => studio.redo() }, '↷'),
        h('button', { class: 'btn', type: 'button', onclick: () => openExport(studio) }, 'Export'),
        spreadButton(studio, undefined, 'layout', go),
        h('button', { class: 'btn', type: 'button', onclick: () => openReview(studio, undefined, 'layout', go) }, 'Review'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => go(`#desk/${book.id}/${last.id}/${book.lastStage}`) }, `Continue · ${STAGE_LABEL[book.lastStage]}`)),
      h('main', { class: 'body' }, grid)),
  );
  draw();
  status();
  // bring pages in to draw real thumbnails, a few at a time
  let alive = true;
  void (async () => {
    for (const p of book.pages) {
      if (!alive) return;
      const a = studio.ensureArt(p);
      if (a.parked) {
        await studio.residency.ensure(a);
        if (alive) draw();
      }
    }
  })();
  const off = studio.on(() => {
    status();
    draw();
  });
  return () => {
    alive = false;
    off();
  };
}
