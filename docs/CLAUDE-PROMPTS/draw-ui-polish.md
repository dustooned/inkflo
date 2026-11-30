# GPT task — Draw loop: tool value slider, tool-change HUD, pick layer under pen

Copy everything below the line into GPT-5 Codex (or any coding agent with this repo checked out).
Three commits, in order; stop if a check fails.

---

## Task

Three small UI changes to the **Draw desk** that make drawing with tools faster on mouse and touch,
plus a polish checklist applied only to the surfaces you touch. No redesign, no new subsystem, no
new dependency.

Why these three: the reference studies found the drawing loop needs (a) a value control you can
scrub without aiming at a 12 px thumb, (b) a transient read-out of what is in hand, and (c) a way to
choose the layer under the pen without opening a panel. Everything else in that family — command
strip, workspace presets, QuickMenu — is a separate decision.

Evidence in the repo; read it, do not re-derive it:

- `docs/research/procreate-ui-style.md` §2 (control kit), §3 (metrics), §8 (motion and feedback).
- `docs/research/procreate-integration-matrix.md` Part I rows **G5** (notification bar), **G8**
  (slider component), **G14** (layer under pen).
- `docs/research/csp-ui-and-palettes.md` §3 and §6 — a small state strip and one honest mode switch.

## Read first, in this order

1. `CLAUDE.md` — the six repo rules.
2. `docs/BUILD-STATUS.md` — read "Draw sidebar, compact chrome and follow-up checks", "Icons,
   tooltips and the canvas menu", and "UI audit P0/P1/P2 fixes". Several of these rows are already
   built; do not rebuild them.
3. `src/ui/brushcontrols.ts` (the whole file), `src/ui/desks/draw.ts` (`showBrushControls`,
   `setTarget`, `layerButton`, `updateLayerButton`, the tool list near the end), `src/ui/desk.ts`
   (`DeskCtx`, the rail, the menu renderer), `src/styles/tokens.css`.
4. `e2e/harness.mjs` and `e2e/touch.e2e.mjs` — the test style you must match.

## Ground rules

- Every touch target is at least `var(--tap)` (44 px). Grow the hit area with padding; do not grow
  the visual bar.
- No hover-only affordance. If it exists on mouse hover it must exist on touch.
- No layout shift. Transient surfaces are absolutely positioned over the stage.
- Respect `prefers-reduced-motion`; use the existing duration tokens, add none.
- Keyboard: reachable by Tab, Escape closes, focus returns to the trigger.
- Do not change drawing behaviour, brush maths, or undo semantics. UI state (target selection) is
  not an undo step.
- Do not touch `docs/research/`. A one-line entry in `docs/BUILD-STATUS.md` is allowed if useful.

## A. Tool value slider (commit 1)

`ui/brushcontrols.ts` renders a native `<input type=range>` plus a native number input. It works,
but on a tablet the thumb is small, the number field is a small box, and there is no way to nudge a
value without aiming. Rebuild the behaviour inside the same exported `brushControl(...)` signature so
the call sites in `draw.ts` (size, opacity) and anywhere else keep working unchanged.

1. **Scrub the read-out.** Pointer-drag horizontally on the value read-out changes the value:
   1 px = one `step`, `Shift` = 1/10 step (round to the step at commit), pointer capture, and a
   `pointerup` that did not move more than 3 px focuses the number input instead of changing it.
2. **Touch-sized groove.** Keep the visual groove thin; make the interactive band 44 px tall with
   padding. The thumb's hit area must be at least 24 px even when the mark is small.
3. **Fine mode.** Holding `Shift` while dragging the groove also uses 1/10 step.
4. Keep `aria-valuetext`, the logarithmic mapping, and the `commit` callback semantics.
5. Optional, only if time allows: a long-press on the read-out opens a small numeric keypad popover
   (one shared component, used by size and opacity). If you skip it, say so in the summary.

**Acceptance**

- A pure helper (export it) turns a scrub delta into a clamped, stepped value, including the
  logarithmic case; unit-test it in a new `src/ui/brushcontrols.test.ts` against the fake DOM in
  `src/test/fakes.ts`.
- e2e (new `e2e/drawhud.e2e.mjs`): drag the size read-out 20 px right, draw a stroke, and assert the
  stroke's brush size grew by the expected step (the page data holds the stroke's brush settings).
- Keyboard still works: arrows change the range, typing commits on Enter.

## B. Tool-change HUD (commit 2)

Right now switching tool, variant or brush is silent. Add one transient chip that says what is in
hand — the Procreate notification line, at inkflo's scale.

1. Build the label with a **pure** exported function, e.g.
   `toolChip({ toolLabel, variantLabel, brushName, sizePt, opacity })` →
   `"Brush · G-pen · 6.0 pt · 100%"`. Omit parts that do not apply: eraser variants show the
   variant, vector pen shows the brush, selection tools show only the tool.
2. Render one `<div class="tool-chip" role="status" aria-live="polite">` appended to the stage,
   top-centre, `pointer-events: none`. Show for 1200 ms, then hide. Reuse the same element rather
   than stacking chips; restart the timer on each change.
3. Call it when the tool or variant changes, when a brush is picked, and when size or opacity is
   committed. Do **not** show it mid-stroke (a `live` stroke in progress suppresses it).
4. Reduced motion: hide immediately after the timeout, no fade.

**Acceptance**

- Unit tests for `toolChip` covering tool-only, tool+variant, tool+brush, and empty inputs.
- e2e: press `e` on the Draw desk, assert the chip reads an eraser variant; wait 1.4 s, assert it is
  gone; press `i` and assert it comes back.
- The chip never covers the canvas centre and does not move any existing control.

## C. Pick layer under pen (commit 3)

The target is either "Panel under pen" (`'auto'`) or a layer chosen from the Layers popover. Add an
explicit pick from the canvas — the CSP "select layer" operation, at inkflo's scale.

1. Add **Pick layer under pen** to the layer button's menu (the button built by `layerButton`, used
   in both the context bar and the inspector).
2. While active: the next canvas tap picks the topmost **drawing** layer in the current panel group
   whose content covers the point — raster alpha for painted layers, stroke hit-test for vector
   layers. Reuse the existing residency/alpha sampling and `hitStroke`; do not add new hit maths.
3. On pick: set the target to that layer (pinned), toast its name, and return to the tool that was
   in hand. On miss: keep the target, say "No drawing layer there."
4. Escape cancels; choosing the item again cancels; changing desk cancels.
5. The menu item shows a check when the picker is armed.

**Acceptance**

- e2e (extend `e2e/drawhud.e2e.mjs`): paint on layer A, add layer B above A, arm the picker, tap a
  point painted only on A, draw, and assert the new stroke landed on A's layer id.
- Escape from the armed picker leaves the target unchanged.
- Picking does not create an undo step; the next drawing action does.

## D. Polish pass (only the surfaces you touched)

Apply, and report: 44 px targets; hit-area padding; `:focus-visible` ring on every new control;
no layout shift; reduced motion; `aria-label` on icon-only buttons; one radius and spacing from
`tokens.css` (no new magic numbers); no hover-only states; the chip and the picker both work at
1024 px wide and in touch mode.

## Definition of done

- `npm test`, `npx tsc --noEmit`, `npx vite build` pass.
- `npm run e2e` passes, including the new spec (it starts its own dev server).
- Check by eye at 1400 px and 1024 px, mouse and touch: scrub size, switch tools, pick a layer,
  draw on it.
- Summary: files, the pure helpers you added and where they are tested, what you skipped (the keypad,
  anything else), and any place the code disagreed with this prompt.

## Non-goals

- **QuickMenu / canvas long-press.** The gesture budget is already spent on the canvas: a touch
  long-press opens the canvas menu (`ui/desk.ts`), a hold also arms QuickShape in the Draw desk, and
  two fingers are transform and pan. A QuickMenu needs its own gesture decision and its own content
  design — do not bolt it on here.
- The Focus command strip, workspace presets, mode-switch wording (`CSP-G1`–`G3`) — separate prompt.
- New icons, font changes, palette changes, motion beyond the chip.
- Any change to brush rendering, stroke maths, or the undo stack.
