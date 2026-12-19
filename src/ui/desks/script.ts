import { prefs } from '../prefs';
import type { Beat, Letter } from '../../doc/model';
import { bindDialogue, parseLine, reconcileDialogue, replaceDialogue } from '../../geom/lettering';
import { hasSpeaker, lineFromParts, lineParts, LINE_KINDS, speakerProblem, type LineKind } from '../../geom/scriptline';
import { newId } from '../../doc/model';
import { cutsForCount } from '../../geom/carve';
import { downbeatPanel, revealIssues } from '../../geom/composition';
import { printOf, readerSpreads } from '../../geom/printkinds';
import type { DeskCtx, DeskMode } from '../desk';
import { h, toast } from '../dom';
import { openDialogue } from '../dialogue';
import { formatScriptCode, parseScriptCode, SCRIPT_LEGEND } from '../../geom/scriptcode';
import { seg } from '../dom';
import { jsonButtons } from '../codeeditor';
import { bookData, pageData } from '../../geom/pagedata';
/**
 * Script: the page as a list of panels (stored as beats). Each becomes a panel on the page; its lines
 * become balloons.
 */
export function scriptDesk(ctx: DeskCtx): DeskMode {
  const { studio, book, page } = ctx;
  const vertical = printOf(book).kind === 'webtoon';
  function addPanel(at: number): void {
    const id = newId('bt');
    change('Add panel', () => page.beats.splice(at, 0, { id, desc: '', lines: [] }));
    ctx.stage.querySelector<HTMLTextAreaElement>('[data-beat-description="' + id + '"]')?.focus();
  }

  /**
   * Edit beats live while typing, with one undo step per finished edit. Caption reviews changes to linked wording.
   */
  let before: { beats: Beat[]; balloons: Letter[] } | null = null;
  const begin = () => {
    before ??= { beats: structuredClone(page.beats), balloons: structuredClone(page.balloons) };
  };
  const commit = (label: string) => {
    if (!before) return;
    const was = before;
    before = null;
    reconcileDialogue(book, page, ctx.panels());
    const now = { beats: structuredClone(page.beats), balloons: structuredClone(page.balloons) };
    if (JSON.stringify(was) === JSON.stringify(now)) return;
    studio.run({ label, do: () => Object.assign(page, structuredClone(now)), undo: () => Object.assign(page, structuredClone(was)) }, true);
  };
  const change = (label: string, fn: () => void) => {
    begin();
    fn();
    commit(label);
    ctx.chrome();
  };

  const reorder = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= page.beats.length || to >= page.beats.length) return;
    change('Move panel', () => page.beats.splice(to, 0, ...page.beats.splice(from, 1)));
  };
  const setupValue = (pageId: string, beatId: string) => JSON.stringify([pageId, beatId]);
  const pageIndex = book.pages.indexOf(page);
  function revealControl(b: Beat, index: number): HTMLElement {
    const picked = b.reveal ? setupValue(b.reveal.pageId, b.reveal.beatId) : '';
    const candidates = book.pages.slice(0, pageIndex + 1).flatMap((p, pi) =>
      p.beats.slice(0, p === page ? index : undefined).map((beat, i) => ({
        value: setupValue(p.id, beat.id),
        label: 'Page ' + (pi + 1) + ', panel ' + (i + 1) + (beat.desc ? ' · ' + beat.desc.slice(0, 46) : ''),
      })));
    const select = h('select', { 'aria-label': 'Setup for panel ' + (index + 1) },
      h('option', { value: '' }, 'Not a reveal'),
      picked && !candidates.some((c) => c.value === picked) ? h('option', { value: picked, selected: true }, 'Setup missing or out of order') : null,
      candidates.map(({ value, label }) => h('option', { value, selected: value === picked }, label)));
    select.addEventListener('change', () => change('Set reveal setup', () => {
      if (!select.value) delete b.reveal;
      else {
        const [pageId, beatId] = JSON.parse(select.value) as [string, string];
        b.reveal = { pageId, beatId };
      }
    }));
    return h('label', { class: 'field' }, 'This panel pays off', select);
  }

  function nextRevealPage(b: Beat): number | undefined {
    const print = printOf(book);
    if (print.binding === 'web') return;
    const spreads = readerSpreads(book.pages.length, print.rtl);
    const setup = book.pages.findIndex((p) => p.id === b.reveal?.pageId);
    const start = spreads.findIndex((p) => p.includes(Math.max(pageIndex, setup)));
    const side = print.rtl ? 0 : 1;
    return spreads.slice(start + 1).map((p) => p[side]).find((i) => i !== null) ?? undefined;
  }

  function moveReveal(beat: Beat, destination: number): void {
    const to = book.pages[destination];
    if (!to || page.cuts.length || to.cuts.length || page.balloons.length || to.balloons.length || page.groups.some((g) => g.layers.length) || to.groups.some((g) => g.layers.length)) return;
    const snapshots = new Map(book.pages.map((p) => [p, structuredClone(p.beats)]));
    const after = new Map([...snapshots].map(([p, beats]) => [p, structuredClone(beats)]));
    const [moving] = after.get(page)!.splice(page.beats.indexOf(beat), 1);
    after.get(to)!.push(moving!);
    for (const beats of after.values()) {
      for (const b of beats) {
        if (b.reveal?.pageId === page.id && b.reveal.beatId === beat.id) b.reveal.pageId = to.id;
      }
    }
    const apply = (pages: typeof snapshots) => { for (const [p, beats] of pages) p.beats = structuredClone(beats); };
    studio.run({ label: 'Move reveal to next spread', do: () => apply(after), undo: () => apply(snapshots) });
    location.hash = '#desk/' + book.id + '/' + to.id + '/script';
  }

  // ---- Code view: the page's script as text, parsed live into the beats
  let view: 'cards' | 'code' = (() => { try { return localStorage.getItem('inkflo:script-view') === 'code' ? 'code' : 'cards'; } catch { return 'cards'; } })();
  const setView = (v: 'cards' | 'code') => { view = v; try { localStorage.setItem('inkflo:script-view', v); } catch { /* private mode */ } ctx.chrome(); };
  const code = h('textarea', { class: 'script-code-input', spellcheck: false, 'aria-label': 'Script as code', autocapitalize: 'off', autocomplete: 'off' });
  const shade = h('pre', { class: 'script-code-shade', 'aria-hidden': 'true' });
  const problems = h('ul', { class: 'script-code-problems', 'aria-live': 'polite' });
  const live = h('ol', { class: 'script-code-live', 'aria-label': 'Panels as read so far' });
  const editor = h('div', { class: 'script-code-editor' }, shade, code);
  let applyTimer = 0;
  const sameBeats = (a: { desc: string; lines: string[] }[]) => a.length === page.beats.length && a.every((b, i) => b.desc === page.beats[i]!.desc && JSON.stringify(b.lines) === JSON.stringify(page.beats[i]!.lines));
  function paint(): void {
    const parsed = parseScriptCode(code.value);
    shade.replaceChildren(...parsed.lines.map((l, i) => h('div', { class: 'cl' + (l.error ? ' bad' : '') },
      h('span', { class: 'ln' }, String(i + 1)), ...l.tokens.map((t) => h('span', { class: 't-' + t.kind }, t.text)), '\n')));
    problems.replaceChildren(...parsed.errors.map((e) => h('li', {}, h('button', { type: 'button', onclick: () => jumpTo(e.line) }, 'Line ' + e.line), ' ', e.message)));
    live.replaceChildren(...parsed.beats.map((b, i) => h('li', {},
      h('b', {}, 'Panel ' + (i + 1)), h('span', {}, b.desc.split('\n')[0] || 'No description yet'),
      h('small', {}, b.lines.length + (b.lines.length === 1 ? ' balloon' : ' balloons')))));
    syncScroll();
  }
  function syncScroll(): void { shade.scrollTop = code.scrollTop; shade.scrollLeft = code.scrollLeft; }
  function jumpTo(line: number): void {
    const rows = code.value.split('\n');
    const at = rows.slice(0, line - 1).reduce((n, r) => n + r.length + 1, 0);
    code.focus();
    code.setSelectionRange(at, at + (rows[line - 1]?.length ?? 0));
  }
  /** Apply the text to the page now (live while typing; one undo step per editing session). */
  function applyCode(): void {
    clearTimeout(applyTimer);
    const parsed = parseScriptCode(code.value);
    if (sameBeats(parsed.beats)) return;
    begin();
    const kept = page.beats;
    page.beats = parsed.beats.map((pb, i) => kept[i] ?? { id: newId('bt'), desc: pb.desc, lines: [] });
    parsed.beats.forEach((pb, i) => { const b = page.beats[i]!; b.desc = pb.desc; replaceDialogue(page, b, pb.lines); });
  }
  let pauseTimer = 0;
  code.addEventListener('input', () => {
    paint();
    clearTimeout(applyTimer);
    clearTimeout(pauseTimer);
    applyTimer = window.setTimeout(applyCode, 250);
    // a pause in typing closes the undo step, so Undo works without leaving the editor
    pauseTimer = window.setTimeout(() => { applyCode(); commit('Edit script'); }, 1500);
  });
  code.addEventListener('scroll', syncScroll);
  code.addEventListener('blur', () => { clearTimeout(pauseTimer); applyCode(); commit('Edit script'); ctx.chrome(); });
  code.addEventListener('keydown', (e) => {
    // Tab indents instead of leaving the editor (Shift+Tab still moves focus away)
    if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); code.setRangeText('  ', code.selectionStart, code.selectionEnd, 'end'); code.dispatchEvent(new Event('input')); }
  });
  function codeView(el: HTMLElement): void {
    // keep the student's own text (comments, spacing) unless the page changed elsewhere
    if (document.activeElement !== code && !sameBeats(parseScriptCode(code.value).beats)) code.value = formatScriptCode(page.beats);
    if (!code.value) code.value = 'PANEL 1: ';
    paint();
    const legend = h('aside', { class: 'script-legend', 'aria-label': 'How to type a script' },
      h('h4', {}, 'How to type'),
      h('dl', {}, SCRIPT_LEGEND.flatMap((l) => [h('dt', {}, h('code', {}, l.code)), h('dd', {}, l.means)])),
      h('h4', {}, 'Panels so far'), live,
      h('p', { class: 'note' }, 'Changes apply as you type. Each pause in typing is one undo step.'),
      h('details', { class: 'script-developers' }, h('summary', {}, 'For developers (JSON)'),
        jsonButtons(`${book.title} page ${book.pages.indexOf(page) + 1}`, () => pageData(book, page)),
        jsonButtons(book.title, () => bookData(book), 'Whole book (JSON)')));
    el.replaceChildren(withPages(h('div', { class: 'script-code' }, h('div', { class: 'script-code-main' }, editor, problems,
      h('div', { class: 'beat-actions' }, h('div', { class: 'flex-wrap-8' }, h('span', { class: 'spacer' }),
        // enabled from the start: the click applies what was typed, so a new page's first script can go straight to Layout
        h('button', { class: 'btn primary', type: 'button', onclick: () => { applyCode(); commit('Edit script'); sendToLayout(); } }, 'Send to Layout →')))), legend)));
  }

  /** The book's pages beside the writing, so a script reads as a whole and not one page at a time. */
  function withPages(main: HTMLElement): HTMLElement {
    const list = h('nav', { class: 'script-pages', 'aria-label': 'Pages in this script' },
      h('h4', {}, vertical ? 'Sections' : 'Pages'),
      book.pages.map((p, i) => h('a', { href: `#desk/${book.id}/${p.id}/script`, 'aria-current': p === page ? 'page' : null },
        h('b', {}, `${vertical ? 'Section' : 'Page'} ${i + 1}`),
        h('small', {}, p.beats.length ? `${plural(p.beats.length, 'panel')}` : 'Not written yet'),
        p.beats[0]?.desc ? h('span', {}, p.beats[0].desc) : null)),
      h('button', { class: 'btn', type: 'button', onclick: () => {
        const next = vertical ? studio.addPage(page) : studio.addPage();
        location.hash = `#desk/${book.id}/${next.id}/script`;
      } }, vertical ? '+ Add section' : '+ Add page'));
    return h('div', { class: 'script-layout' }, list, h('div', { class: 'script-main' }, main));
  }

  function focusLine(beat: Beat, index: number): void {
    const row = ctx.stage.querySelector<HTMLElement>(`[data-line="${beat.id}/${index}"]`);
    (row?.querySelector<HTMLInputElement>('input:not([hidden])') ?? row?.querySelector('textarea'))?.focus();
  }

  function addLine(beat: Beat, at: number, kind: LineKind): void {
    change('Add dialogue line', () => {
      bindDialogue(page, beat).splice(at, 0, { id: newId('dl') });
      beat.lines.splice(at, 0, lineFromParts({ kind, speaker: '', words: '' }));
    });
    focusLine(beat, at);
  }

  /** One line as type, speaker and words. It is stored as the written line ("MAYA: Too late."). */
  function lineRow(beat: Beat, panel: number, index: number): HTMLElement {
    const key = `Panel ${panel + 1}, line ${index + 1}`;
    const now = lineParts(beat.lines[index]!);
    const type = h('select', { 'aria-label': `${key} type` }, LINE_KINDS.map((k) => h('option', { value: k.id, selected: k.id === now.kind }, k.label)));
    const speaker = h('input', { 'aria-label': `${key} speaker`, placeholder: 'Who', maxlength: 31, value: now.speaker, hidden: !hasSpeaker(now.kind), list: 'script-speakers' });
    const words = h('textarea', { rows: 1, 'aria-label': `${key} words`, placeholder: now.kind === 'box' ? 'Meanwhile…' : now.kind === 'sfx' ? 'KRAK!' : 'What they say' });
    words.value = now.words;
    const problem = h('p', { class: 'warnline', role: 'alert', hidden: true });
    const save = () => {
      const wrong = hasSpeaker(type.value as LineKind) ? speakerProblem(speaker.value) : null;
      problem.hidden = !wrong;
      problem.textContent = wrong ?? '';
      speaker.hidden = !hasSpeaker(type.value as LineKind);
      if (wrong) return;
      const previous = beat.lines[index] ?? '';
      const next = lineFromParts({ kind: type.value as LineKind, speaker: speaker.value, words: words.value }, previous);
      if (next === previous) return;
      begin();
      bindDialogue(page, beat);
      beat.lines[index] = next;
      commit('Edit dialogue');
      // show how the line now reads ("Listen: run" typed with no name makes Listen the speaker)
      const read = lineParts(next);
      type.value = read.kind;
      speaker.value = read.speaker;
      speaker.hidden = !hasSpeaker(read.kind);
      words.value = read.words;
    };
    for (const field of [type, speaker, words]) field.addEventListener('change', save);
    words.addEventListener('keydown', (e) => {
      // Enter starts the next line; Shift+Enter breaks the line inside this balloon
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      save();
      addLine(beat, index + 1, type.value as LineKind);
    });
    return h('div', { class: 'script-line', 'data-line': `${beat.id}/${index}` },
      type, speaker, words,
      h('button', { type: 'button', class: 'script-line-remove', title: 'Remove line', 'aria-label': `Remove ${key}`, onclick: () => change('Remove dialogue line', () => {
        bindDialogue(page, beat).splice(index, 1);
        beat.lines.splice(index, 1);
      }) }, '✕'),
      problem);
  }

  function panelCard(b: Beat, i: number, downbeat: boolean, warning: string | undefined): HTMLElement {
    const desc = h('textarea', { rows: 2, placeholder: 'A wide shot of the rooftop at night…', 'aria-label': `Panel ${i + 1}, what we see`, 'data-beat-description': b.id });
    desc.value = b.desc;
    desc.addEventListener('focus', begin);
    desc.addEventListener('input', () => (b.desc = desc.value));
    desc.addEventListener('change', () => commit('Edit panel'));
    const destination = warning && b.reveal ? nextRevealPage(b) : undefined;
    const target = destination === undefined ? undefined : book.pages[destination];
    const canMove = target && [page, target].every((p) => !p.cuts.length && !p.balloons.length && !p.groups.some((g) => g.layers.length));
    const add = (label: string, kind: LineKind) => h('button', { class: 'btn', type: 'button', 'aria-label': `Add ${label.toLowerCase()} to panel ${i + 1}`, onclick: () => addLine(b, b.lines.length, kind) }, '+ ' + label);
    return h('section', { class: 'beat', 'aria-label': `Panel ${i + 1}` },
      h('header', {},
        h('h4', {}, `Panel ${i + 1}` + (downbeat ? ' · Downbeat' : '')),
        h('button', { type: 'button', title: 'Move panel up', 'aria-label': `Move panel ${i + 1} up`, disabled: i === 0, onclick: () => reorder(i, i - 1) }, '↑'),
        h('button', { type: 'button', title: 'Move panel down', 'aria-label': `Move panel ${i + 1} down`, disabled: i === page.beats.length - 1, onclick: () => reorder(i, i + 1) }, '↓'),
        h('button', { type: 'button', title: 'Delete panel', 'aria-label': `Delete panel ${i + 1}`, onclick: () => change('Delete panel', () => page.beats.splice(i, 1)) }, '✕')),
      h('label', { class: 'field' }, 'What we see', desc),
      h('div', { class: 'script-lines', role: 'group', 'aria-label': `Panel ${i + 1}, what we read` },
        h('span', { class: 'script-lines-title' }, 'What we read'),
        b.lines.map((_, li) => lineRow(b, i, li)),
        h('div', { class: 'flex-wrap-8' }, add('Speech', 'speech'), add('Caption', 'box'), add('Sound effect', 'sfx'))),
      h('details', { class: 'script-reveal', open: !!b.reveal }, h('summary', {}, 'Is this a surprise reveal?'),
        h('p', { class: 'note' }, 'Pick the panel that sets it up. You get a warning if readers would see the surprise before turning to it.'),
        revealControl(b, i)),
      warning ? h('p', { class: 'warnline', role: 'status' }, warning) : null,
      canMove && destination !== undefined ? h('button', { class: 'btn', type: 'button', onclick: () => moveReveal(b, destination) }, 'Move reveal to page ' + (destination + 1)) : null,
      target && !canMove ? h('a', { href: '#desk/' + book.id + '/' + target.id + '/script' }, 'Review page ' + (destination! + 1) + ' for this reveal') : null);
  }

  /** What the button at the foot will do, said before it is pressed. */
  function nextStep(): HTMLElement {
    const carved = page.cuts.length > 0;
    const says = carved ? `This page already has ${plural(ctx.panels().length, 'panel')}.`
      : page.beats.length ? `Splits this page into ${plural(page.beats.length, 'panel')}.`
        : 'Add a panel first.';
    return h('div', { class: 'script-next' },
      h('span', { class: 'note' }, says),
      h('button', { class: 'btn primary', type: 'button', disabled: !carved && !page.beats.length, onclick: sendToLayout }, carved ? 'Open Layout →' : 'Send to Layout →'));
  }

  function cardsView(el: HTMLElement): void {
    const panels = ctx.panels();
    const downbeat = downbeatPanel(page, panels);
    const issues = new Map(revealIssues(book, page, panels).map(({ index, text }) => [index, text]));
    const speakers = [...new Set(book.pages.flatMap((p) => p.beats.flatMap((b) => b.lines.map((l) => parseLine(l).speaker ?? ''))))].filter(Boolean);
    const body = page.beats.length
      ? [h('div', { class: 'beats' }, page.beats.map((b, i) => panelCard(b, i, downbeat?.index === i, issues.get(i)))),
        h('button', { class: 'script-add-panel', type: 'button', onclick: () => addPanel(page.beats.length) }, `+ Add panel ${page.beats.length + 1}`)]
      : [h('div', { class: 'script-empty' },
        h('h3', {}, 'Write this page one panel at a time'),
        h('p', {}, 'Each card is one panel: what we see, then what we read. When you are done, Send to Layout splits the page to match.'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => addPanel(0) }, 'Add the first panel'))];
    el.replaceChildren(withPages(h('div', { class: 'script-cards' },
      h('h2', {}, `${vertical ? 'Section' : 'Page'} ${studio.pageNumber(page)} script`),
      ...body,
      nextStep(),
      h('datalist', { id: 'script-speakers' }, speakers.map((name) => h('option', { value: name }))))));
  }

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

  const mode: DeskMode = {
    id: 'script',
    actions: [{ label: 'Script to balloons', glyph: '❝', run: () => openDialogue(ctx) }],
    tools: [],
    tool: '',
    pane(el) {
      if (view === 'code') codeView(el);
      else cardsView(el);
    },
    ctx(bar) {
      if (prefs().classroom && view === 'code') { applyCode(); setView('cards'); }
      const views = seg<'cards' | 'code'>([{ id: 'cards', label: 'Cards', icon: 'cards' }, { id: 'code', label: 'Type as text', icon: 'layoutCode' }], view, (v) => { if (view === 'code') { applyCode(); commit('Edit script'); } setView(v); }, 'Script view');
      views.classList.add('code-tool'); // hidden in classroom mode
      bar.append(views);
      bar.append(h('button', { class: 'btn document-option', type: 'button', title: 'Choose which panel and lettering style each line gets', onclick: () => openDialogue(ctx) }, 'Script to balloons'));
      const panels = ctx.panels().length;
      const mismatch = page.cuts.length > 0 && page.beats.length > 0 && panels !== page.beats.length;
      const lines = page.beats.reduce((n, b) => n + b.lines.filter((l) => parseLine(l).text).length, 0);
      bar.append(h('span', { class: 'hint' + (mismatch ? ' warn' : ''), title: mismatch ? 'Adjust the layout so each written panel has a panel on the page.' : '' },
        `${plural(page.beats.length, 'panel')} written · ${plural(lines, 'line')}${mismatch ? ` · layout has ${panels} ⚠` : ''}`));
    },
    inspector(el) {
      const panels = ctx.panels().length;
      el.append(
        h('div', { class: 'insp-head' }, h('div', { class: 'kick' }, 'Script'), h('div', { class: 'ins-title' }, `Page ${studio.pageNumber(page)}`)),
        h('div', { class: 'sec' }, h('h4', {}, 'Page'),
          h('div', { class: 'rows' }, 'Panels written', h('b', {}, String(page.beats.length))),
          h('div', { class: 'rows' }, 'Panels on the page', h('b', {}, String(panels))),
          page.cuts.length && page.beats.length && panels !== page.beats.length
            ? h('p', { class: 'note' }, h('strong', {}, `${page.beats.length} written, ${panels} on the page. `), 'Adjust the layout so each written panel has one.')
            : null),
      );
    },
  };

  function sendToLayout(): void {
    if (page.cuts.length) {
      toast(`This page is already carved (${ctx.panels().length} panels). Edit it in Layout.`);
      location.hash = `#desk/${ctx.book.id}/${page.id}/layout`;
      return;
    }
    if (!page.beats.length) { toast('Write at least one panel first, like “PANEL 1: Wide shot”.'); return; }
    studio.editPage(page, 'Script to panels', ['cuts'], (p) => (p.cuts = cutsForCount(p, p.beats.length, vertical)));
    studio.markStage(page, 'script', 2);
    location.hash = `#desk/${ctx.book.id}/${page.id}/layout`;
  }

  return mode;
}
