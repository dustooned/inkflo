# GPT task — print frame: crop ditch, per-page override, gutter X/Y

Copy everything below the line into GPT-5 Codex (or any coding agent with this repo checked out).
Three commits, in order. Stop after a commit if its checks fail and report instead of pressing on.

---

## Task

Add the print-frame work that the Clip Studio pass identified as worth taking. Three independent,
small changes to the existing print and layout code. No new subsystem, no new dependency, no UI
redesign.

The evidence is in the repo — read it, do not re-derive it:

- `docs/research/csp-page-model.md` §5 (PM1–PM3): per-page print frame, crop ditch, merge ditch.
- `docs/research/csp-inking.md` §6: `CutFrameHorizontalGap` 20.0 / `CutFrameVerticalGap` 50.0 — a
  divide uses **independent** horizontal and vertical gutters.
- `docs/research/procreate-integration-matrix.md` Part II, rows `CSP-I1`, `CSP-I2`, `CSP-I5`.

Do **A** and **B** in this task. **C** is a separate commit and may be skipped if A and B run long —
say so in the summary rather than half-doing it.

## Read first, in this order

1. `CLAUDE.md` — the six repo rules. They are not optional.
2. `docs/BUILD-STATUS.md` — the top section and "Print kinds, Export center and the Gutters group".
   It is the truth about what exists; this prompt may name things imprecisely.
3. `src/geom/printkinds.ts` — `PrintSpec`, `DEFAULT_PRINT`, `printOf`, `specFor`, `coverLayout`.
4. `src/geom/preflight.ts`, `src/io/printexport.ts` (shop/pod and cover paths), `src/io/pdf.ts`
   (`cropMarks`), `src/ui/desks/print.ts`, `src/doc/model.ts` (`PrintSpec`, `Page`, `PageLayout`),
   `src/doc/schema.ts` (the `book.print` block and the page reader), `src/app/studio.ts`
   (`editPage`, `setPrint`), `src/geom/carve.ts` + `src/geom/gutters.ts` (for C).
5. Tests: `src/geom/printkinds.test.ts`, `src/doc/schema.test.ts`, `src/geom/carve.test.ts`.

## Ground rules

- **Derived, never stored.** Gutter bands stay derived from cuts (rule 1). Do not persist band
  geometry, page boxes or mark positions.
- **One undo stack.** Any document change goes through a `Studio` command. For per-page fields use
  `studio.editPage(page, label, ['print'], (p) => …)`; for book fields use `studio.setPrint(spec)`.
- **Defaults reproduce today.** Every new field is optional; absent or `0` must produce exactly
  today's numbers. A `.inkflo` file written before this change must load and print identically.
- **Behaviour, no bytes.** Nothing from Clip Studio ships. No strings, no icons, no constants copied
  from its assets.
- No new dependencies, no framework, no reformatting of untouched files, no changes under
  `docs/research/`.
- If the code contradicts this prompt, follow the code and say so in the summary.

## A. Crop ditch (commit 1)

Today the crop marks sit at `bleed + 3 pt` and the page box has a 0.375 in margin only when
`mode === 'shop'` and marks are on (`src/io/printexport.ts`). Clip Studio keeps an explicit gap
between the trim and the crop line (`Canvas.CropFrameDitch`, 0.01 in on the sampled page). Add that
gap as a setting.

1. `PrintSpec` gains `ditch: number` — inches, `0` ≤ ditch ≤ `0.5`, meaning the clear space between
   the trim edge and the crop mark.
2. `DEFAULT_PRINT` gets `ditch: 0`. `specFor` returns `ditch: 0` (kind presets do not carry a ditch).
3. Add two **pure** helpers in `geom/printkinds.ts` and export them:
   - `framePad(spec, marks)` — the extra margin the page box adds **beyond the bleed**, in inches:
     today's `0.375` when marks are on, plus `ditch`. The box is `trim + 2 × (bleed + framePad)`.
   - `markOffsetIn(spec)` — inches from the trim edge to where a crop mark starts: `bleed + ditch`.
   Keep the current 3 pt standoff in `io/printexport.ts` (`offset = markOffsetIn(spec) * 72 + 3`);
   do not move it into the helper.
4. `doc/schema.ts` `book.print`: parse `ditch` as optional, default 0, reject outside 0–0.5 with the
   same style of message as `bleed`/`safe`.
5. `io/printexport.ts`, shop/pod path: the PDF page box and the `cropMarks` offset both use the
   helpers, so with `ditch: 0` the emitted numbers are unchanged. `TrimBox` stays the trim and
   `BleedBox` stays the bleed — the ditch is outside both.
6. `exportCoverPdf`: same treatment, using the cover's bleed and the same ditch.
7. `ui/desks/print.ts` inspector: a `Crop gap` number field next to Bleed and Safe, 0–0.5 in,
   step 0.025, hint "clear space between the trim and the crop marks". It must mark the spec
   `custom` like the other hand-edited fields do.

**Acceptance**

- `framePad({…DEFAULT_PRINT, ditch: 0}, true) === 0.375`; `markOffsetIn({…, ditch: 0}) === bleed`.
- With `ditch: 0.125`: mark offset grows by 0.125 in per side, the page box grows by 0.25 in per
  axis, `TrimBox`/`BleedBox` values do not move.
- Schema test: `ditch: -0.1` and `ditch: 0.6` are rejected; a missing `ditch` reads as 0 and does not
  make an old file invalid.
- `npm test`, `npx tsc --noEmit`, `npx vite build` pass.

## B. Per-page print override (commit 2)

Today `printOf(book)` is book-wide, so a cover cannot be trim-only while the interior pages bleed,
and a spread cannot widen its safe area.

1. `Page` gains `print?: Partial<PrintSpec>` — but only the page-local keys are allowed:
   `bleed`, `safe`, `ditch`. Binding, right-to-left and blank placement stay book-level; reject them
   in the schema rather than ignoring them silently.
2. `printOf(book, page?)` merges `DEFAULT_PRINT ← book.print ← page.print`. A call with no page
   returns exactly what it returns today.
3. `doc/schema.ts`: parse `page.print` with the same range checks as the book fields; an empty object
   is equivalent to absent and should not be stored.
4. `ui/desks/print.ts`: a "This page" section in the inspector with Bleed, Safe and Crop gap fields
   plus a "Use book setting" button that clears `page.print`. Apply through
   `studio.editPage(page, 'Page print settings', ['print'], …)`. Show inherited values when the page
   has no override, so the fields never read as blank.
5. Use the page-aware values where the question is about **this page**:
   - `geom/preflight.ts` (`preflightPage` already receives the page — use its print values)
   - the view bleed in `ui/desk.ts` (`printOf(book).bleed` → the shown page's print)
   - `ui/panelplacement.ts` bleed and `ui/marktool.ts` safe
   - `io/printexport.ts`: bleed, safe and ditch read per page inside the page loops; binding, rtl and
     blanks stay book-level.
   Leave book-level call sites alone: `publishsite.ts`, `spread.ts`, `ui/desks/script.ts`,
   `geom/composition.ts`, and the reading-order setup in `app/studio.ts`.

**Acceptance**

- A page with `print: { bleed: 0 }` exports with no bleed while its neighbour keeps the book bleed;
  the cover export uses the first/last page's values.
- Book-level `rtl`/`binding`/`blanks` are unaffected by a page override.
- No override → byte-for-byte the same PDF numbers as before (assert via the helpers, not by
  comparing compressed PDFs).
- Schema round-trips a page override and rejects `{ binding: 'web' }` on a page.
- Undo after changing a page override restores the previous state in one step.

## C. Gutter X/Y (commit 3, optional)

`PageLayout.gutter` is one value, but a divide produces two: Clip Studio's own defaults are 20 for
one axis and 50 for the other.

1. `PageLayout` gains `gutterX?: number` and `gutterY?: number` (inches). `gutter` stays as the
   fallback, so an old page is unchanged.
2. In `geom/carve.ts` the gap for a cut is chosen by the cut's dominant axis: a **vertical** cut
   (panels side by side) uses `gutterX`; a **horizontal** cut (panels stacked) uses `gutterY`;
   absent → `gutter`. Do the same where `geom/gutters.ts` builds the band, and where panels are
   inset, so the visible band and the carved panel agree.
3. `ui/desks/layout.ts`: expose the two values when the page has both orientations; keep the single
   Gutter control when it does not.
4. Do not change the meaning of `gutter` for pages that never set the new fields.

**Acceptance**

- A page with one vertical and one horizontal cut, `gutterX: 20/K`, `gutterY: 50/K`, shows bands of
  those widths and panels inset by half of each.
- A page that sets neither renders exactly as before; `carve.test.ts` still passes unchanged apart
  from new cases.

## Definition of done

- `npm test`, `npx tsc --noEmit`, `npx vite build` all pass; report the test counts.
- New tests live beside the code (`geom/printkinds.test.ts`, `doc/schema.test.ts`; add
  `geom/carve.test.ts` cases for C).
- Check by eye before reporting: `npm run dev`, open a book, Print desk → set Crop gap, confirm the
  guides and an exported shop PDF with marks show the gap; set a per-page bleed on page 2 and
  confirm page 1 is unchanged.
- Summary: what changed per file, the numbers you asserted, what you skipped, and any place where
  the code disagreed with this prompt.

## Non-goals

- Merge ditch for spreads (`CropFrameMergeDitch`) — no unambiguous implementation site yet; leave a
  `TODO` comment only if you touch the imposition code.
- Changes to booklet/mini-zine layout, print-kind presets, imposition, bleed rendering, or the
  covers' spine maths.
- Any change to `docs/research/`. A one-line entry in `docs/BUILD-STATUS.md` is allowed under
  "Print frame" if you want the change recorded.
