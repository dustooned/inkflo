# Inkflo drawing-quality research and repair order

2026-12-01. Scope: all seven requested research areas. This is a research deliverable, with
source inspection, controlled current-code executions, vendor documentation and existing tests.
No product code, drawing preset, UI or file-format implementation changed.

## Integration update, 2026-12-02

The findings below describe the December 1 baseline, not a fresh defect list for the deployed app.
[PR #13](https://github.com/dustooned/inkflo/pull/13) now retains captured stroke tilt and timing,
and prevents geometry-only simplification of those captured-input strokes (Q2 and that part of Q4).
Legacy strokes without captured input still need the separate width-fidelity work described in Q4.
[PR #14](https://github.com/dustooned/inkflo/pull/14) shipped Replace Image, with preview and one
undo step for pixels and metadata. Neither change establishes brush parity with CSP or fixes the
other findings by implication. Import, lettering, cadence and release-sampling findings need their
own current-code regression checks before implementation.

The first tablet UI integration is documented in [Tablet workspace polish](tablet-workspace-polish.md).
It covers persistent Layers access, handed layout and mode continuity. Physical-device checks remain open.

## What “close to professional quality” must mean

Artwork must retain its shape, weight, color and text across drawing, editing, rebuild, undo,
save and export. Tools must respond predictably to a pen and touch. Similar feature names and
passing unit tests are insufficient. No numerical CSP/Procreate parity claim is justified yet.

The audit found content-preservation issues that should precede adding more controls. Fixing
these is more valuable than increasing the tool count.

## Coverage of the seven areas

| Area | Research completed | Remaining evidence |
| --- | --- | --- |
| Fill | Current reference extraction and bucket source, parameter evidence, connected-channel probe, existing tests and CSP contracts | Same synthetic files filled in a native CSP session; visible halos, leakage and transformed-reference comparison |
| Vector cleanup | Simplify width-loss and eraser touch/cross probes, source lock/reference audit and existing tests | Native comparison, selected-locked-layer UI check, rendered corner/taper/error measurements |
| Reference workspace | Placed-reference and eyedropper source audit; independent-view gap bounded by search; CSP/Procreate contracts | Actual source/display color sampling and tablet reach/memory measurements |
| Tablet layers/gestures | Current controls, gesture arbitration, lock/touch browser tests and mode-continuity contract | Physical pen/palm input, real hand reach and orientation; full transient-state switching corpus |
| Brush feel | Tilt/timing persistence boundary, dab reconstruction statistics, cadence and endpoint probes, pressure integration audit | Real device pressure curves, pen-to-photon latency, cross-app stroke corpus and legacy-data migration validation |
| Lettering | Existing balloon/Type features, browser layout probe, overflow/Unicode defects and caption tests | IME and on-screen-keyboard hardware behavior; native text-placement comparison |
| File round trips | Current PSD export/import probe plus existing Affinity export through normal UI/reload; format contracts | Fresh native editor re-exports, mask/color-profile corpus and every app/version combination |

Detailed reports:

- [Fill and vector cleanup](drawing-quality-fill-vector.md)
- [Brush feel, tablet layers and gestures](drawing-quality-brush-tablet.md)
- [Reference workspace and lettering](drawing-quality-reference-lettering.md)
- [Artwork interchange and preservation](drawing-quality-interop.md)
- [Earlier tablet Simple Mode study](csp-tablet-ux.md)

## Reproduced findings, separate from proposals

| ID | Finding | Evidence type | Priority |
| --- | --- | --- | --- |
| Q1 | Grouped PSD initially imports five layers, then Draw normalization retains only the first background group; the reduced model is saved | Fresh normal browser UI using the existing Affinity export; source trace in `pageimport.ts`, `desk.ts`, `groups.ts` | P0 |
| Q2 | Live tilt/time are not retained in stored stroke data; a 60° Pencil HB probe reconstructs with zero tilt, changing mean dab diameter from 17.720 to 5.907 px | Current-source boundary plus controlled dab computation; ordinary cached-PNG reload is a separate path | P0 |
| Q3 | Type frame has 643 dark pixels in exported PSD composite sample, zero after supported-layer reimport; patch sample remains unchanged | Controlled actual export/import functions at 300×300 px | P0 |
| Q4 | Simplify reduces a deliberate point-width sequence `[1,4,1]` to `[1,1]` | Current pure-function execution | P1 |
| Q5 | Long unbroken text can exceed a Type frame while `overset` is false; emoji drop cap splits a surrogate pair | Current `layoutType` browser probe with deterministic metrics | P1 |
| Q6 | Same constant-speed path has 1.363/2.726/5.452 px smoothing lag at 4/8/16 ms sampling | Current smoothing computation, not physical display latency | P1 |
| Q7 | A synthetic pen release beyond the last move is omitted from the stored endpoint | Browser pen event probe and Draw pointer-up source | P1 |
| Q8 | Four-/six-pixel gap closure leaves a connected three-pixel channel unfilled; touched-part erasing requires a true crossing | Controlled current functions; native CSP tolerance/output not yet observed | P1 comparison baseline |

Other **source-backed gaps or risks**, not all runtime-proven defects: placed-image fill references
are explicitly skipped; global calibration helpers lack production consumers in the bounded search;
vector correction has a selected-lock path needing verification; the reference source view does not
exist in the searched UI; keyboard avoidance needs physical-device testing. See each report's exact
boundary rather than converting these into unconditional failure claims.

## Implementation batches proposed by the evidence

1. **Preserve content.** Repair grouped-import normalization, retain live stroke channels with a
   backward-compatible data contract, and include Type frames in PSD child artwork. Each fix needs
   an end-to-end regression covering the lifecycle that exposed it; a cached bitmap or preview is
   not an adequate substitute.
2. **Preserve intentional edits.** Keep point width during simplify; validate locks; correct Unicode
   drop caps and honest overflow; specify release sampling without treating zero release pressure
   as an intentional terminal taper.
3. **Tune drawing consistency.** Measure cadence-independent filters, pressure activation/curves,
   start/end shape and color/alpha behavior. Retain the fast brush path and measure cost on actual
   classroom devices. No claim that all quality work is just UI rearrangement remains appropriate.
4. **Close fill/vector behavior gaps.** Run broken-ring, narrow-channel, soft-edge and crossing
   fixtures. Decide transformed-PNG reference behavior and eraser/reference scope from outcomes.
5. **Polish tablet workflows.** Improve access to the Layers controls that already exist, add a
   focused reference companion, and make text/selection controls reachable. Prove mode continuity
   and physical keyboard/hand behavior before claiming tablet parity.
6. **Certify named handoffs.** Run the original corpus through named versions of CSP, Affinity and
   Krita; record which paths preserve appearance, metadata or editability. Keep `.inkflo` as the
   editable source and use PNG replacement for small artwork revisions.

These batches are proposed work, not implemented changes or reliable effort estimates. Stroke
schema/replay and import normalization deserve more care than a small cosmetic change.

## Reference evidence and reproducibility

REA re-read the installed CSP 5.0.4 tool database at
`Settings/PAINT/Tool/english/EditImageTool.todb`, SHA-256
`c06ba91bf341f099aa5bda1004d05c99d660dbb45c9acd01a9a8d2ef7a21a77e` (893,952 B).

- `ev_8b85a3088fa2d4af182088379c89d53adebc7784b1fdabcc74eb55359e1f1687`: complete selected
  Variant schema and one row; names establish controls, not their runtime implementation.
- `ev_3c742878b2089ed71b41f809280a1caf567e5b26115b2be67f9127da8c95e1c4`: bounded 50-row sample
  of selected columns, explicitly truncated. This is not the complete tool catalogue.
- Supplemental read-only SQLite query selects VariantID 6/20/21 exactly and confirms 406 total
  variants. It rechecks the old defaults without implying equality between slider values and feel.

Local scripts, JSON, original synthetic PSD/PNG fixtures and the exported REA checkpoint are under
`.rea-work/drawing-quality-2026-12-01/`. Per-topic reports contain reproduction inputs and checks.
Official documentation is linked beside the claims it supports in those reports. CSP 5.2 tablet
documentation is versioned separately from the installed 5.0.4 build. Proprietary presets, icons,
materials and implementation code are not copied into Inkflo.

Native disassembly was not available with the configured Ghidra Java environment; no provider
repair or software installation was performed. Windows UI exploration did not produce a new native
PSD comparison because filename targeting was unreliable; the dialog was cancelled. These limits
do not invalidate the reproducible Inkflo defects, but do limit comparative-quality conclusions.

## Verification and remaining work

Existing focused tests passed: 43 fill/vector unit cases, 58 brush/gesture unit cases and 35
lettering unit cases. Browser checks passed: three layer-lock cases, one touch case, two caption
cases, and four import/replace cases. These are bounded regressions; they missed the new cases.
The controlled counterexamples are research probes, not newly installed product regression tests.

All seven areas now have a source-backed research baseline and acceptance criteria. Cross-app
native execution and physical-tablet certification remain **partially answered**, not complete.
The next useful step is the content-preservation batch, followed by measured comparison work.
