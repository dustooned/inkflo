# Drawing quality: brush feel, tablet layers and gestures

**Implementation follow-up, 2026-12-01:** new strokes now retain final-sample tilt/time with
source DPI through storage, replay and point-changing edits. The tilted-pencil browser regression
checks identical pixels after undo/redo, reload and explicit rebuild; unit coverage includes speed
dynamics and old-data fallback. See [Build status](../BUILD-STATUS.md). Historical input that was
never saved cannot be recovered. The remaining measurements below describe the research baseline;
smoothing cadence, release sampling, calibration integration and physical-device checks remain open.

2026-12-01. Research only. Source snapshot: current `beta` checkout following `bb024dd`;
no drawing-engine or UI changes were made. This complements [the tablet UX study](csp-tablet-ux.md).

## Findings that change the implementation order

**1. Preserve the captured stroke before tuning its feel.** The live Draw sampler captures
pressure, tilt and time (`src/ui/desks/draw.ts:599`). The stored `Stroke` has positions and pressure,
but no tilt/time channels (`src/doc/model.ts:156`); commit saves positions and pressure only
(`src/ui/desks/draw.ts:838`). `toRecord` reconstructs zero tilt and synthetic sample times
(`src/draw/replay.ts:59`). This is a confirmed data-loss boundary, not merely a missing control.

The Pencil HB preset enables tilt shading (`src/draw/brushes.ts:97`), and dab generation uses tilt
to change diameter, opacity, angle and roundness (`src/engine/brush/dabs.ts:141`). A controlled
Chromium module probe measured the consequence:

| Same source path and pressure | Direct record | Stored/reconstructed record |
| --- | ---: | ---: |
| Tilt X | 60 degrees | 0 degrees |
| Mean dab diameter | 17.720 px | 5.907 px |
| Mean shading amount | 1 | 0 |
| Dab count | 142 | 424 |

Fixture: `pencil-hb`, 300 dpi, width .03 in, seed 42, points `(1,1)`, `(1.5,1)`, `(2,1)` in inches,
constant pressure .6. Both use the same `toRecord` brush and `dabsForStroke`; the direct record
substitutes tilt X 60 and times `[0,80,160]`, while the reconstructed record has tilt zero and
times `[0,8,16]`. The size/shading difference here follows tilt; this fixture is not a timing-only
experiment. These are dab statistics, not a screenshot comparison or hardware latency measurement.

This affects **explicit Rebuild from strokes** (`src/ui/desks/draw.ts:1906`) and consumers of
`toRecord`, including styled vector rendering (`src/render/vector.ts:118`). It does **not** establish
that every normal PNG-backed reload or export is visibly wrong: cached bitmaps can preserve the
original result. A reload test alone therefore cannot certify replay fidelity.

**2. Smoothing depends on event delivery rate.** Exponential smoothing uses a fixed factor per
sample (`src/engine/brush/smoothing.ts:122`); motion filtering averages a sample count
(`src/engine/brush/smoothing.ts:46`). Their effective time behavior changes with sample frequency.
The separate stabilization prefilter does use a time window (`src/engine/brush/smoothing.ts:62`).

| Constant-speed path, amount .5, exponential mode | Trailing distance before `finish` |
| --- | ---: |
| Sample every 4 ms | 1.363 px |
| Sample every 8 ms | 2.726 px |
| Sample every 16 ms | 5.452 px |

Probe: `new Smoother(.5, false)`, push `x = t * .4`, `y = 0`, pressure .5, zero tilt,
`t=0…960 ms`, then subtract final output X from 384. The finite-time input path is identical;
only sampling cadence differs. This is measured algorithmic lag in source coordinates, **not**
pen-to-photon latency. Coalesced events are correctly consumed (`src/ui/desk.ts:468`), which makes
cadence testing more important across browsers and devices. A bounded search of `src` found no
`getPredictedEvents` consumer. Prediction is an optional future optimization, not a prerequisite
for fixing the persistence and cadence boundaries.

**3. Pen calibration helpers are not shown to be connected to Draw.** The source-wide search
for `mapPressure` and `PenProbe` returned the helpers and their unit tests only
(`src/engine/core/pen.ts:101`, `:140`); Draw currently consumes raw `PointerEvent.pressure`.
The tested helpers are useful building blocks, but their existence does not establish a working
app-level calibration screen or global pressure response. The G-pen's separate light/balanced/firm
brush response is implemented and tested (`src/draw/brushes.test.ts:45`). Do not conflate these.

**4. Tablet Layers already has useful detail.** The current Layers trigger names the chosen
layer or “Panel under pen” (`src/ui/desks/draw.ts:525`). Layer rows contain thumbnails, names,
clipping/transparency status, visibility and locking (`src/ui/layerspanel.ts:244`), and options
provide undoable Move up/Move down (`src/ui/layerspanel.ts:148`). The gap is efficient compact
presentation and reach, not inventing layers or assuming none of these controls exists.

**5. Gesture quality needs arbitration tests.** `src/ui/desk.ts:365` arbitrates primary pointer,
second touch, pinch, and modifier touch. Finger drawing is deferred until movement, a second
finger can cancel an in-progress touch stroke, and a short unmoved pinch triggers undo/redo.
The implementation explicitly permits selection tools to use touch even with finger drawing off
(`:407`). This can be useful, but must be explained and tested. The 550 ms hold menu (`:361`) and
300 ms undo/redo gesture window (`:493`) are Inkflo constants, not measured CSP timing.

**6. The release position can be dropped.** In a separate browser probe, two pen-type pointer
sequences had the same down position and final move 80 screen pixels to the right. One released
at the move position; the other released a further 80 screen pixels right. Both stored precisely
the same X endpoints (2.5235365 → 3.7326760 in), with three points and no page errors.
Draw's `up` calls `endStroke` without sampling its `p/e` (`src/ui/desks/draw.ts:2398`). This proves
the controlled event sequence ignores the new release location; how often hardware delivers a
different final location remains unknown. The final zero-pressure pen-up value should not simply
replace the last contact pressure without a deliberate endpoint/taper policy.

## Reference behavior: documented, not implementation equivalence

Procreate documents separate StreamLine pressure smoothing, speed-sensitive stabilization,
motion filtering, expression, and taper behavior. Its motion-filter description is not simply
a moving sample average. Inkflo's similarly named controls therefore do **not** establish equivalent
output. Use a shared stroke corpus to compare results rather than copying slider numbers.
[Official Brush Studio reference](https://help.procreate.com/procreate/handbook/brushes/brush-studio-settings)

CSP documents finger drawing as a preference linked across Simple/Studio, allowing finger
navigation while the pen draws. Its gesture manual documents two-finger undo, three-finger redo,
pan, pinch and rotation. These establish interaction intent, not browser palm-rejection capability.
[Finger/pen settings](https://support.clip-studio.com/en-us/faq/articles/20230039)
· [Gesture reference](https://help.clip-studio.com/en-us/manual_en/750_gestures/Basic_touch_gestures.htm)

## Executed checks

- `npx vitest run src/engine/brush/stabilize.test.ts src/engine/brush/dabs.test.ts src/draw/replay.test.ts src/draw/brushes.test.ts src/engine/core/pen.test.ts src/app/gestures.test.ts`:
  **58 tests passed in six files**. They cover mathematical pressure curves, preset snapshots,
  deterministic replay, DPI scaling, visible taps, short flick taper and filter behavior.
- `node --test e2e/layerlock.e2e.mjs`: **three browser cases passed**, including alpha lock,
  fill lock behavior, clip-to-below, undo/redo and persistence checks.
- `node --test e2e/touch.e2e.mjs`: **one browser case passed**, covering touch selection/movement,
  two-touch transform and undo. CDP-injected touch pointers exercise browser event handling;
  they are not physical-device evidence.
- The source-module measurements above used local Vite, headless Chromium, and read-only imports
  of `Smoother`, `toRecord`, `dabsForStroke`, and `strokeLength`. No production file was changed.
- The endpoint probe dispatched pen-type PointerEvents through `.stagearea` in a fresh disposable
  browser book: down `(x,y)`, move `(x+80,y)`, up `(x+160,y)` versus a second stroke at another Y
  with down `(x,y)`, move `(x+80,y)`, up `(x+80,y)`. This is synthetic event-path evidence, not pen hardware.

Existing test success is valuable but insufficient for matching a reference application's drawing
quality. It does not prove pressure calibration integration, preserved tilt/timing, measured display
latency, palm rejection, cross-layout state continuity, or comfortable hand reach.

## Acceptance contracts before a “near professional quality” claim

These are proposed **Inkflo contracts**, not claims of CSP or Procreate's internal implementation.

| Priority | Controlled experiment | Required result |
| --- | --- | --- |
| P0 | Record pressure/tilt/time ramps with Pencil HB and a speed-dynamic custom brush; commit, undo, redo, normal save/reload, explicit rebuild, vector conversion and export separately | Each applicable path retains the captured channels or has an explicit, tested legacy fallback. Compare actual alpha/width profiles, not only metadata. Preserve older documents. |
| P1 | Replay the same timed path sampled at 4/8/16 ms, with coalesced batches and pauses, at identical zoom | Define and enforce a bounded lag/profile difference; no large change in feel just because event batching changes. Keep intentional pulled-string distance constant on screen. |
| P1 | Light-pressure onset, firm press, sustained ramp, tap, short flick, slow curve, fast curve, lift and cancelled stroke | Smooth monotonic size/opacity response for the intended brush; visible taps; no terminal blob, trailing hook or unexpected live-to-committed jump. Cancel restores both pixels and history. |
| P1 | Pointer-up arrives at a different location/time from the final move | Preserve the intended final contact geometry, with an explicit policy for zero-pressure release. The synthetic browser probe above confirms a release-only movement can currently be lost. Prevent a long catch-up segment or thick terminal blob. |
| P1 | Global pressure settings, G-pen pressure preset, and per-brush dynamics | A student's choice demonstrably changes the next real pen stroke, is understandable, survives reload, and does not change old stroke snapshots. Show missing device pressure honestly. |
| P1 | Pen stroke plus palm/touch, touch-first then pen, second finger, third finger, lost capture, pointercancel and rapid gesture retries | No accidental marks, stuck stroke, double undo, lost redo, or accidental QuickShape constraint. One finished drawing operation is one undo edit. |
| P1 | Selected layer + active selection + unsaved strokes + zoom/rotation; switch Studio/Simple/Focus, then undo/redo | Preserve page pixels, selected layer, tool/variant, brush settings, selection and view. Presentation changes add no content undo step. |
| P2 | Layer selection, visibility, lock, clipping, order, duplicate and Replace Image at 1024×768 and 768×1024, both handed layouts | Active target and group stay evident; controls remain reachable; reorder is undoable; dismissing layer controls does not unexpectedly draw. Measure actual hit areas, including coarse-pointer CSS, instead of relying on icon dimensions. |
| P2 | Brush-size/opacity/color changes while palettes open and close; dense page, 1/10/30 visible layers, common and large brushes | Record event-to-next-render distribution, commit duration, missed frames and memory for a named device/browser/viewport. Set targets from actual classroom devices; do not infer 60 fps from unit-test duration. |

For visual comparison, use original Inkflo fixtures: straight pressure ramps, hairpins, small loops,
hatching, 20/100/400 px taps and flicks, angled pencil shading, repeated low-opacity strokes, and
slow/fast copies of the same curve. Render against light/dark/checker backgrounds at 100% and 200%.
Keep seed, DPI, physical brush width and sample stream in the report. Judge pressure response,
edge continuity, taper and endpoint placement separately from whether the line looks attractive.

## Remaining physical-device evidence

An iPad with Pencil and a Windows or Android pressure pen should run the same fixture set, recording
device, OS, browser/app version, stylus, display refresh rate and finger-drawing settings. Test both
hands and orientation changes. A high-frame-rate camera is needed for pen-to-photon claims;
browser timestamps alone exclude device and display delays. Palm rejection, prediction quality,
pressure activation force, hover, tilt and keyboard occlusion remain unverified here.

The immediate recommendation is **preserve stroke channels, then tune cadence and endpoints,
then polish compact controls**. Adding more brush parameters before those checks could make the
feature list longer while leaving artwork fidelity and tablet consistency unchanged.
