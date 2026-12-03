# Codex handoff — Clip Studio pass, build queue, and backlog

**Navigation and experience study, 2026-12-02:** read
[the comparative UX plan](research/ux-experience-study.md) before broad UI changes. It compares
Procreate, CSP, Affinity and 2Dope against the pushed selection/Easy-export work, separates observed
facts from proposals, and prioritizes target clarity, workspace recovery and Find/Show me while
preserving the comics desks. This is research, not a deployed redesign.

**Tablet UX correction, 2026-12-01:** read [the follow-up study](research/csp-tablet-ux.md)
before acting on CSP-G1–G4 or UI1–UI4. Android workspace inventories do not define Simple Mode.
Inkflo already has compact chrome and visible undo/redo. Preserve editing state on presentation
switches; the old reset/confirmation recommendation conflated different CSP preferences.

2026-11-29 · this is the single entry point for the work that came out of the Clip Studio Paint
reverse-engineering pass. Read it top to bottom before touching code. It points at the detailed
documents; it does not replace them.

Copy the **Kickoff** section into Codex, or paste this whole file. Either way, Codex must read the
files named in §1 before writing anything.

## 0. Working tree — read before starting

This handoff was written across several concurrent work streams; the repo moves. At the last check
(2026-11-29 21:18 PT) the branch was `wip/page-import`, my documents were committed (`46e291a`,
`21d4437`), and the tree held an **uncommitted page-import feature** — `src/ui/pageimport.ts`,
`e2e/pageimport.e2e.mjs`, `src/io/importplan.test.ts`, edits to `app/studio.ts`, `ui/home.ts`,
`ui/bookview.ts`, `styles/app.css`, `vite.config.ts`, and a bundled pdf.js licence. None of that is
part of this handoff.

Do **not** start on a dirty tree:

1. Run `git status`. If it is not clean, stop and ask for the work to be committed or stashed, or work
   on a branch/worktree.
2. Note the branch. This was written on `wip/page-import`; if these tasks belong on `main`, create the
   branch first.
3. Re-read the files in §1 once that settles. Shapes may have moved; the contracts in this handoff
   still hold.

## Kickoff

```
Read docs/CODEX-HANDOFF.md in full, starting with §0. If git status is not clean, stop and report.
Then read the files named in §1, and do Task 1 only, in the order A then B, one commit each.
Stop and report if a check fails; do not press on to Task 2.
```

---

## 1. Read first, in this order

1. `CLAUDE.md` — the six repo rules (page document is truth, one undo stack, no backend, clean-room,
   one renderer, no framework). They are binding.
2. `docs/BUILD-STATUS.md` — top section (2026-11-29) and "Print kinds, Export center and the Gutters
   group". The truth about what exists; this handoff may name things imprecisely.
3. `docs/research/csp-page-model.md` — what a `.clip` is, the page/frame/layer model, and the four
   print-frame additions (`PM1`–`PM4`).
4. `docs/research/csp-inking.md` — 255 sub-tools and 406 parameter sets from CSP's SQLite tool
   database; the five inking additions (`IN1`–`IN4`).
5. `docs/research/csp-ui-and-palettes.md` — the 47/37 palette kinds, the 22-item command bar, the
   868 commands, and the four interface additions (`UI1`–`UI4`).
6. `docs/research/procreate-integration-matrix.md` — Part I is Procreate, Part II is CSP
   (`CSP-A1` … `CSP-I7`). This is the decision record; do not re-litigate it.
7. The two build prompts: `docs/CLAUDE-PROMPTS/print-frame-batch.md` and
   `docs/CLAUDE-PROMPTS/draw-ui-polish.md`. They contain the edge cases; read the one you are
   executing end to end.

## 2. What this pass established

Method: CSP 5.0.4 (`CLIPStudioPaint.exe`, SHA-256 `11a8ceab…3b93e0b89`), two saved `.clip`
documents (17,412,557 B SHA `22c6508a…`; 19,551,539 B SHA `10b2ac55…`), and the shipped SQLite tool
database (893,952 B SHA `c06ba91b…`). Container parsing plus REA `inspect_sqlite_database`; no app
launch. Evidence IDs `ev_b3838d6b…` (tool DB schema) and `ev_f8981c3e…` (`.clip` database schema).

Facts that matter to the build:

- A `.clip` is a `CSFCHUNK` tag–size–payload chain; `CHNKSQLi` is a full SQLite document database,
  `CHNKExta` chunks are `extrnlid`-addressed side data. The chain parses to the last byte.
- The document model is **Project → Canvas → Layer**, with the print frame stored **per page**
  (`Canvas.CropFrame*`) and repeated on `Project` as defaults: trim, ditch, inner frame, safe margins.
- `LayerType` is a storage bitfield, not a purpose enum. Frame borders, text layers and balloons are
  identified by side columns; a lettered balloon is a balloon object that owns its text.
- The tool database is the complete parameter space, not a brush table: ~500 columns, one node per
  sub-tool, one variant per parameter set.
- The UI is palettes plus a **state** strip: 47 palette kinds on tablet vs 37 on desktop, a 22-item
  command bar that is identical on both, and 868 distinct commands.
- inkflo already has most of it: balloons with tails, vector eraser modes, frame borders derived from
  cuts, fill gap/threshold/grow, per-layer fill reference, PSD I/O, print PDF with bleed and marks.
  Most matrix rows exist to record **parity**, not work.

What was added to the repo in this pass:

| File | State |
|---|---|
| `docs/research/csp-page-model.md` | new |
| `docs/research/csp-inking.md` | new |
| `docs/research/csp-ui-and-palettes.md` | new |
| `docs/research/procreate-integration-matrix.md` | Part II added; Part I untouched so existing `G1–G15` references still resolve |
| `docs/REA-QUEUE.md` | CSP deliverables marked written; open items marked |
| `CLAUDE.md`, `docs/EXPLORE-DESK-UI.md`, `docs/BUILD-STATUS.md` | pointers and a dated entry |
| `docs/CLAUDE-PROMPTS/print-frame-batch.md`, `draw-ui-polish.md` | new build prompts |
| `.rea-work/csp-page-model/*.py` | local evidence scripts, git-ignored |

These documents are committed (`21d4437`, `46e291a`). No task code has been started; `git status`
is the check that matters before Task 1 — see §0.

## 3. Build queue

Three tasks. Each is independently shippable and has its own prompt file. Do them in this order.

### Task 1 — Print frame (prompt: `print-frame-batch.md`)

Two commits:

- **A. Crop ditch.** `PrintSpec` gains `ditch` (inches, 0–0.5, default 0) — the clear gap between
  trim and crop mark. Two pure helpers in `geom/printkinds.ts`: `framePad(spec, marks)` (margin beyond
  the bleed) and `markOffsetIn(spec)` (`bleed + ditch`). Thread through `schema.ts`, the Print
  inspector, and `io/printexport.ts` (shop/pod and cover).
- **B. Per-page override.** `Page.print?: Partial<PrintSpec>` limited to `bleed`, `safe`, `ditch`;
  `printOf(book, page?)` merges `DEFAULT_PRINT ← book.print ← page.print`; use the page-aware values
  in preflight, view bleed, panel placement, mark tool and per-page export. Binding/rtl/blanks stay
  book-level. Mutate through `studio.editPage(page, label, ['print'], …)`.

**Gotchas Codex will hit**

- The page box grows by **2 × (bleed + framePad)** — adding ditch once shifts the trim off-centre.
- `TrimBox` and `BleedBox` do **not** move. The ditch is outside both.
- With `ditch: 0` and no page override the emitted numbers must be identical to today's.

**Acceptance**: `framePad`/`markOffsetIn` and the schema rejections unit-tested; a page with
`bleed: 0` exports without bleed while its neighbour does not; `npm test`, `npx tsc --noEmit`,
`npx vite build` pass.

### Task 2 — Draw loop (prompt: `draw-ui-polish.md`)

Three commits:

- **A. Tool value slider.** Rebuild `ui/brushcontrols.ts` behind the same `brushControl(...)`
  signature: scrub the read-out (1 px = 1 step, Shift = 1/10), 3 px threshold before it counts as a
  drag, 44 px interactive groove, keep the log mapping and `aria-valuetext`.
- **B. Tool-change HUD.** Pure `toolChip({…})` → `"Brush · G-pen · 6.0 pt · 100%"`; one
  `role="status"` chip on the stage, 1200 ms, suppressed mid-stroke, reduced-motion aware.
- **C. Pick layer under pen.** Menu item on the layer button; next canvas tap picks the topmost
  drawing layer covering the point (reuse existing alpha sampling and `hitStroke`), pins the target,
  toasts the name. Escape cancels.

**Gotchas**

- The scrubber must not steal the click that focuses the number field.
- Picking a layer is **not** an undo step; the next drawing action is.
- Canvas long-press is already taken (canvas menu and QuickShape); do not attach a QuickMenu here.

**Acceptance**: pure helpers unit-tested; new e2e specs on `e2e/harness.mjs` for scrub → stroke
width, chip text and timeout, pick-layer → stroke lands on the right layer; `npm run e2e` passes.

### Task 3 — Token consolidation (no prompt file; small)

Measured drift after the 2026-11-14 audit:

| Finding | Numbers | Work |
|---|---|---|
| Four type scales | `--fs-*` 121 uses, `--t-*` 16, `--type-*` 5, hard `14px` body | migrate 21 uses to `--fs-*`, delete `--t-*` and `--type-*` |
| Three radius families | `--r-*` 87, `--radius` 3, `--r`/`--r-lg` | migrate 3, delete aliases |
| Dark palette duplicated | ~30 declarations written twice (`@media` + `[data-theme=dark]`) | add a `css.test.ts` assertion that both blocks define identical properties and values |

No visual change is intended; if a value differs, report it instead of picking one.

## 4. Open REA backlog (research, not Codex build)

Ordered by leverage. `docs/REA-QUEUE.md` holds the old tier list; this supersedes its order.

| # | Target | Question | Needs | Unlocks |
|---|---|---|---|---|
| 1 | **Krita** (GPL, installed) | template contents, halftone algorithm in source, `.kra` layer mapping | source + app, no runtime | cheapest real import; a halftone we can check ours against |
| 2 | **Webcomic readers ×3** | DOM/CSS of page-flip, vertical-scroll, archive-heavy readers | live sites; REA's browser works here | Publish Kit reader modes, chapter model, 404/OG handling |
| 3 | **PdfCraft / PDF-X** | client-side PDF/X-4 realistic, or RGB + preflight + conversion recipe? | installed app + X-4 spec | removes "ask your printer" from the Print desk |
| 4 | **CSP frame-border geometry** | shared border, gutter band, or offset paths — and what survives resize | the two saved `.clip` files | validates `geom/carve.ts` against the reference |
| 5 | **CSP tone + export presets** | mono declaration, tone line, what export dialogs set | strings + `.clip` canvases | closes the tone/export half of the CSP queue |
| 6 | **`.clip` import** | read panels, layers and balloons into inkflo | container work is done; needs vector/layer decode | students arrive with `.clip` |

Not now: Moho/FilmCraft motion (only when the Motion desk is next), the Procreate Brush Studio table
(drawing-features already covers the surface).

## 5. Polish backlog (beyond the two prompts)

- **48 inline `style:` in TS** (up from the ~40 BUILD-STATUS records) — convert the static spacing
  and flex ones to classes; leave dynamic values inline.
- **23 `:hover` rules vs 10 `:focus-visible`** — audit hover-only states for touch parity and focus.
- **Reduced motion is thin** — 2 blocks for 5 transition timings; the new chip and scrubber must use
  the same rule.
- **Simple/Focus follow-up** (`CSP-G1`–`G3`): audit the existing chrome and test state continuity;
  see the 2026-12-01 tablet study. Workspace presets remain optional. No 22-button target or
  reset confirmation is justified by the static workspace inventory.
- **Capability gaps still open** (not polish): alpha lock (`D2`), clip-to-below (`D3`), Color Balance
  (`C4`), QuickMenu (`G13`).

## 6. Environment note

This session could not take screenshots of the app: `vite` cannot start (esbuild spawns with pipes →
`EPERM`), Playwright cannot launch Chrome (`EPERM`), and `dist/` has no built `index.html` or bundle.
REA's own Chrome does browse public URLs, so the webcomic pass is feasible; a local pixel pass needs
`npm run build` with wider permissions, or a running dev server and screenshots dropped in the repo.

Codex should do the manual checks listed in each prompt at 1400 px and 1024 px, mouse and touch.

## 7. Rules for this work

- Behaviour and proportions, never bytes. Nothing from Clip Studio, Procreate or Adobe ships — no
  icons, brushes, tones, fonts, layouts or strings.
- The page document is the truth; panels, gutters and print geometry stay derived.
- One undo stack per book; every document mutation goes through a `Studio` command.
- No new dependencies for these tasks. (The repo has since added `pdfjs-dist` for page import; that
  predates this handoff and is not a reason to add more.)
- No framework, no reformatting untouched files, no edits under
  `docs/research/` (one dated line in `docs/BUILD-STATUS.md` is fine).
- If the code contradicts this handoff, follow the code and say so in the summary.

## 8. Definition of done (all tasks)

- `npm test`, `npx tsc --noEmit`, `npx vite build` pass; `npm run e2e` passes for Task 2.
- Manual checks from the prompt at 1400 px and 1024 px, mouse and touch.
- Report: what changed per file, the numbers asserted, what was skipped, where the code disagreed
  with the prompt, and the test counts.
