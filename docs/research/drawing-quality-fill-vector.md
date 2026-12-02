# Drawing quality: fill behavior and vector cleanup

2026-12-01 · Research only. Source baseline `bb024dd`; no application code changed. This pass
uses current Inkflo source, controlled executions of its pure functions, existing tests, and
official CSP documentation. It does **not** report a live CSP comparison or tablet playtest.

**December 2 integration note:** this is a historical probe report. PR #13 now keeps strokes with
captured tilt/timing intact during simplification. The explicit-width probe below still describes
the legacy path without captured input; it must not be read as proof that new captured strokes lose
their width. See the [audit update](drawing-quality-audit.md#integration-update-2026-12-02).

## Conclusions

Inkflo already has useful fill and vector primitives. Similar control names do not establish
equivalent output quality. The earlier [CSP inking inventory](csp-inking.md) correctly identifies
parameter names, but its broad parity judgments and small effort estimates need these qualifications:

- Gap closing demonstrably trades fine connected detail for leak resistance. A dedicated narrow-area
  behavior needs a controlled visual comparison, not an assumption that it is a small barrier-map fix.
- Deliberately adjusted vector width can be lost by simplification. This was reproduced locally.
- The vector option labeled **Touched part** requires a geometric crossing; a tap or parallel graze
  does nothing. That is narrower than CSP's documented touched-area contract.
- Placed-image layers are explicitly excluded from fill-wall extraction. This matters when revised
  transparent Affinity/CSP artwork is brought back through Replace Image.
- Cross-layer erase targeting and cross-layer intersection reference are different capabilities.
  Inkflo can target several layers, but computes each layer's crossings independently.

## Evidence and scope

| ID | Evidence | What it establishes |
| --- | --- | --- |
| FV-S1 | [Fill options and barrier preparation](../../src/engine/fill/fill.ts#L17), [flood/grow](../../src/engine/fill/fill.ts#L161) | Alpha threshold, seed-limited gap closure, contiguous flood and under-line growth; source inspection |
| FV-S2 | [FillKit](../../src/draw/fillkit.ts#L139), [wall sources](../../src/draw/replay.ts#L105), [reference flags](../../src/geom/groups.ts#L101) | Reference flags, panel walls, cached maps, placed-image exclusion and later grow/shrink; source inspection |
| FV-S3 | [Simplify](../../src/draw/vectoredit.ts#L166), [point selection](../../src/draw/vectoredit.ts#L215) | Simplification scores position and pressure; explicit point-width values are copied only at retained nodes |
| FV-S4 | [Vector eraser](../../src/engine/core/vectorcut.ts#L98), [Inkflo adapter](../../src/draw/vectoredit.ts#L227), [UI application](../../src/ui/desks/draw.ts#L1789) | Strict-crossing touched-part mode and per-layer crossing calculation |
| FV-P1 | Pure-function probe below | Width bulge loss, touch/cross distinction, connected narrow-channel omission; observed execution of Inkflo functions |
| FV-T1 | Existing tests below | Tested regression cases pass; no relative CSP-quality conclusion follows |

No new REA MCP evidence record is claimed for these Node probes. CSP documentary observations
are labeled separately from current Inkflo execution. No proprietary brush, code or asset was copied.

## Fill comparison

CSP documents separate color tolerance, alpha-edge handling, grow/shrink shape, gap closure,
layer exclusions and vector-path reference options. A matching knob label alone does not prove
pixel equivalence. [Official Advanced Fill manual](https://help.clip-studio.com/en-us/manual_en/420_fill/Advanced_Fill.htm)

| Behavior | Inkflo today | Quality implication / next check |
| --- | --- | --- |
| Gap closure | Distance-limited barrier; effective radius is capped by the seed's distance to ink | Test both leak protection and retention of intentional openings, varying seed location |
| Fine detail | No separate narrow-area option in `FillOptions`; returned closing band grows from the flooded component | A connected three-pixel channel is missed deeply when gap closing reaches four pixels in FV-P1; not proof of CSP superiority |
| Edge coverage | Binary fill mask, alpha threshold, then two-pixel growth into nonzero-alpha line pixels | Assess visible halos at 100%, print scale, semitransparent ink and colored paper; old no-halo prose is not a universal quality guarantee |
| Grow/shrink | Four-neighbor mask growth/shrink in panel region after fill (`scaleMask`, fillkit.ts:70) | No direct equivalence to CSP's rectangle/round/darkest-pixel modes; test diagonal corners and growth beyond thin boundaries |
| Color tolerance | The line bucket reads alpha walls, not RGB similarity; existing color-region operations elsewhere are separate | Do not advertise the alpha threshold as CSP color tolerance. Opaque reference art requires an explicit interpretation policy |
| Reference layers | Visible `fillRef` layers from the local group and Background; `all` reads visible non-colour layers | This is broader than the old claim of reference-by-type only. Explain actual scope; test hidden group and zero-opacity references because alpha extraction does not composite those states |
| Placed PNG reference | `refAlpha` skips every `layer.image`, even when its `fillRef` flag is set | Re-imported line art cannot currently act as bucket walls through this path. Decide whether to support a transformed/cropped alpha reference or visibly explain the restriction |
| Panels | Panel union and seams become walls; Gutters can pass an explicit region | Strong existing protection, but tests should include transformed panels and art outside clipping boundaries |
| Leftovers/enclose | Separate hole recoloring and enclosed-region operations already exist | These are not equivalent to automatic narrow-area detection during a normal bucket action |

**Inkflo choice:** preserve the existing fast reference-layer bucket. Improve measured defects and
make its rules understandable before adding every CSP fill option. A narrow-area change must prove
it does not reconnect genuine openings or recolor neighboring regions.

## Vector comparison

CSP distinguishes touched-area, nearest-intersection and whole-line erasing; intersection reference
may span vector layers. Its correction tools also expose joining, local/whole-line simplification,
endpoint constraints and width adjustments. [Official vector manual](https://help.clip-studio.com/en-us/manual_en/180_layers/Vector_layers.htm)

| Behavior | Inkflo today | Quality implication / next check |
| --- | --- | --- |
| Touched part | `intersection` filters touches to true crossings; tap/graze probe makes no edit | Rename/explain this stricter behavior or implement a true touched-area mode; do not silently imply CSP parity |
| Up to crossings | Splits the touched line at crossings found within the same layer's stroke list | Test cross-layer reference separately; erasing across several layers does not supply their lines as mutual boundaries |
| Width brush | Inserts local samples even on sparse segments; interpolates pressure and point width; clamps multiplier to 0.1–4 | Existing tests cover fast/slow swipes and alignment. Test width continuity and accumulated edits visually |
| Simplify | RDP-like position score plus pressure score; endpoint `pw` values retained | FV-P1 loses `pw=[1,4,1]` bulge. Make width preservation part of simplification's error budget |
| Smooth | Neighbor averaging moves internal points; endpoints stay fixed | Corner retention and loop shrinkage need measured fixtures; endpoint stability alone does not ensure fidelity |
| Connect | No explicit endpoint-join operation found in the bounded `src/draw` and `draw.ts` search | Study a deliberate join tool with distance, angle and property rules; avoid silently merging nearby linework |
| Selection reach | `hitStroke` uses base stroke width (`vectoredit.ts:19`); rendered local point widths can be larger | Verify whether visibly thickened segments are selectable at their visible edges |
| Locks/history | `editableVectors` filters locks, but `vectorTargets` returns an active vector layer directly (`draw.ts:409`); simplify uses it | Potential selected-locked-layer simplify path: source trace only, needs UI verification. Every correction must respect locks and create one undo edit |

**Inkflo choice:** fix loss of intentional line shape/weight and inconsistent editing semantics
before adding compound cleanup commands. A convenience “clean up” action can make destructive
differences harder to understand if its primitives have not been measured.

## Controlled executions performed

Vite's `ssrLoadModule` loaded current pure functions; probes did not edit a book or write application
source. To reproduce from `beta`, run Node in ESM mode, create a Vite server with
`server.middlewareMode=true`, load the modules below, then close the server in `finally`.

### FV-P1a: explicit width versus simplification

```js
const { simplify } = await server.ssrLoadModule('/src/draw/vectoredit.ts');
const stroke = {
  pts: [{x:1,y:1},{x:2,y:1},{x:3,y:1}], pressure: [.8,.8,.8],
  pw: [1,4,1], w: .03, brushId: 'maru-pen', seed: 1,
};
const result = simplify(stroke, .005);
// Observed: two endpoint nodes, pw=[1,1]. Deliberate center width is gone.
```

### FV-P1b: touched-part eraser

Using the same stroke, `eraseStrokes` with radius `.02`, mode `intersection`, pass `ink`, DPI 300:

| Path | Observed edit |
| --- | --- |
| One point `(2,1)` on the centerline | none |
| Parallel swipe `(1.8,1.015)` → `(2.2,1.015)`, inside eraser reach | none |
| Crossing `(2,.8)` → `(2,1.2)` | line split |

These are Inkflo execution facts. The CSP manual documents a different touched-area expectation;
its precise hit tolerance still needs a live same-fixture comparison.

### FV-P1c: connected narrow channel

Create a 50×50 alpha map with a closed outer box at x/y `3..46`; add vertical lines x=23 and
x=27 at y `15..43`, joined at y=43. The three-pixel channel x `24..26` remains open at its top.
Seed the outer chamber at `(10,10)`. Threshold 24, under-line growth 2; probe `(25,35)`.

| Gap setting, px | Outer chamber fills | Channel mouth fills | Deep channel fills |
| --- | --- | --- | --- |
| 0 | yes | yes | yes |
| 2 | yes | yes | yes |
| 4 | yes | yes | no |
| 6 | yes | yes | no |

This is the reproducible fine-detail/leak-resistance tradeoff to carry into the CSP comparison.
It is not evidence that disconnected regions should be filled or that CSP passes this fixture.

## Fixture suite for the next native/browser comparison

Use our own synthetic art, fixed source dimensions and matching physical page sizes. Record exact
build, brush, DPI, alpha/color interpretation and settings. Match behavior, not slider numbers.

| ID | Fixture and variations | Measurements / safety checks |
| --- | --- | --- |
| F1 | Broken ring: 0,1,2,3,4,6,8-pixel gaps; hard/soft edges; seed near/far from line | Exterior leak pixels, interior missed pixels, repeatability; distinguish successful protection from lost detail |
| F2 | Connected narrow channels and acute hatching wedges, 1–8 pixels wide | Missed interior pixels after bucket and after Leftovers; no contamination across intentional openings |
| F3 | Semitransparent/colored ink on white, dark paper and transparency; diagonal corners | Composite halo and overfill at native scale and print scale; source alpha must remain unchanged |
| F4 | Lines split across local/Background/hidden/locked/zero-opacity layers and a transformed placed PNG | Reference inclusion and scope exactly explained; fill stays inside panel/selection; original art stays intact |
| V1 | T, X, shallow-angle and endpoint meetings on same/different layers; tap/graze/cross/swipe | Exact retained endpoints, width/taper at cuts, no unintended neighboring line deletion |
| V2 | Straight geometry with strong pressure and `pw` bulges; sparse/oversampled curves and sharp corners | Max centerline displacement, local width error, preserved endpoints/corners; reduce node count only within chosen error bounds |
| V3 | Near endpoints with same/different color, brush and direction; crossing without endpoint proximity | Explicit joining candidate/preview, safe rejection of ambiguous candidates; no automatic unrelated merges |
| V4 | Locked selected layer, locked group, hidden layer, cancel mid-drag; multi-layer edits | No prohibited mutations; cancel restores every touched stroke; one undo/redo restores geometry and rendered pixels |

After each applied case, compare undo, redo, saved reload and export at the source pixel dimensions.
Physical tablet tests add rapid swipes, small targets, hand occlusion and pressure; mouse/Node tests
cannot establish their quality.

## Priority and acceptance gates

1. **P1 — preserve artwork during cleanup.** Simplification retains deliberate point-width and
   pressure features within a stated error bound. Lock/group-lock cases make no edit. Cancellation,
   undo, redo and reload restore both stroke metadata and visible pixels.
2. **P1 — make reference-art behavior explicit.** A placed transparent PNG either participates in
   fill walls through its actual placement/crop/panel transform or the UI clearly states that it
   cannot. Do not let a fill-reference switch imply a capability its extraction path skips.
3. **P1 — establish fill quality baseline.** Run F1–F4 in Inkflo and the recorded CSP build. Choose
   narrow-area behavior from measured leakage/detail results. Do not label a new algorithm cheap
   until memory, performance, replay and selection clipping are evaluated.
4. **P2 — clarify vector erase modes and references.** Resolve tap/graze semantics and independent
   target-versus-reference layer scope. A multi-layer correction is one undo step.
5. **P2 — corner/width fidelity, then joining.** Measure smoothing and simplify on V2 before adding
   endpoint joining or compound cleanup. Keep previews and a visible cancel route.

No strict numerical parity score is claimed yet. Set tolerances from the intended print/view size
and the controlled results, rather than choosing a universal pixel count for every DPI.

## Validation performed and remaining unknowns

Existing tests passed: `fill.test.ts` 9, `fill2.test.ts` 6, `fillkit.test.ts` 15,
`vectoredit.test.ts` 12, `fill.perf.test.ts` 1: **43 tests total**. The synthetic 1920×1080 ring
fill logged approximately **34 ms** in this desktop Node run; its regression ceiling is 1500 ms.
This does not measure page compositing, UI latency, repeated operations, tablets or CSP performance.

The focused command initially named `src/engine/core/vectorcut.test.ts`, but that file does not
exist; no standalone vectorcut test coverage is claimed. Existing eraser coverage ran through
`vectoredit.test.ts`. Tests currently cover useful primitives, but they do not invalidate the
counterexamples above or demonstrate application-level lock/history behavior.

Remaining: native CSP outputs for F1–V4; actual transformed-PNG fill reference design; UI lock-path
verification; rendered stroke-width error comparisons; redo/persistence after correction; physical
pen/palm interaction. A shipped parameter catalogue is not runtime equivalence evidence.
