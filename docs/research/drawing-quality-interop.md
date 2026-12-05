# Drawing quality: artwork interchange and preservation

2026-12-01. Research only, current `beta` source following `bb024dd`. No product changes.
This study uses current source, controlled browser execution, existing UI tests, and an existing
Affinity-exported artifact. It does not claim a newly completed CSP/Krita/Affinity native round trip.

## Findings requiring correction before a quality claim

### IQ-1 — imported PSD groups can disappear when the desk initializes

**Observed browser execution:** the existing Affinity 3.3.3 re-export in
`.rea-work/affinity-3.3.3/The Last Train.psd` was imported through Book > Import pages > Read files >
Keep PSD layers > Import pages, in a fresh test browser profile. The preview classified it as layered.
Immediately after import, the page held five image layers in four named background groups:
Paper, two Ink layers, Lettering, and Panel borders and gutters. Once the Draw desk settled,
only Paper remained in the page model. A flushed save and reload retained that reduced state.
No page error was emitted. No production/student book was used.

**Owning source:** `materializeImport` creates a new background group for each distinct PSD
path (`src/io/pageimport.ts:110` onward). Desk panel derivation calls `syncGroups` and marks the
book dirty when it changes (`src/ui/desk.ts:217`). `syncGroups` reconstructs the list with only
the first background group (`src/geom/groups.ts:62`). The importer can produce multiple such
groups, so the document invariant and normalization disagree.

This is a **P0 content-preservation defect**, not a limitation of PSD or proof Affinity discarded
the layers. A preview-only check or querying metadata before the destination desk settles misses
it. The four existing import/replace browser cases passed during this study; they do not cover
this full grouped-PSD lifecycle.

Reproduction and results: `.rea-work/drawing-quality-2026-12-01/affinity-artifact-probe.mjs` and
`affinity-artifact-result.json`. The result separates `initial`, settled `before`, and reloaded
`after`, so persistence of an already-reduced page cannot be mistaken for a successful import.
The import used book fit, not source-size mode; one-pixel resampling differences are outside
the group-loss finding.

### IQ-2 — Type frames appear in a PSD composite but not its child layers

**Controlled current-code probe:** created an original 2×2-inch, 150-dpi page with one Type
frame (`INKFLO TYPE`) and one half-transparent red image patch. Exported it through `pagePsd`,
wrote the PSD using the same `ag-psd` library, opened it through `openImportSource`, materialized
its supported layers, and rendered the returned page at the same 300×300 pixels.

| Measurement | Exported composite | Reimported supported layers |
| --- | ---: | ---: |
| Dark pixels in the fixed text-region sample | 643 | 0 |
| RGBA sample inside the red patch | `[255,126,123,255]` | `[255,126,123,255]` |
| PSD child content | Paper and Transparent patch | Same two layers; no Type frame artwork |

The RGB patch sample is the rendered composite over the page's paper, not a claim of source
alpha preservation for every image. The two PNG results were visually inspected.

**Owning source:** `src/io/psd.ts:131` creates lettering from `page.balloons`; the child list at
`:161` has no corresponding `page.texts` paint operation. The composite at `:176` uses the full
page renderer, which includes Type frames. Import legitimately prefers the declared supported
layers (`src/io/pageimport.ts:73`), so it loses content that only exists in the composite.

This probe bypasses the file-dialog UI and calls the actual export/import functions; it isolates
the format behavior. It is not a new native CSP result. The native CSP open-dialog attempt was
cancelled after Computer Use could not reliably target the filename control. No fixture was
opened or re-exported by CSP during this pass, and no native preference/document was changed.

Reproduce with `node .rea-work/drawing-quality-2026-12-01/interop-probe.mjs`. The script retains
`typed-frame.psd`, `original.png`, `imported.png`, and `interop-result.json`. Fixing the export must
ensure every visible text element is represented in the child composite; editable PSD type is a
separate feature decision.

## What is supported, and what is intentionally lossy

| Path | Current source-backed behavior | Necessary quality gate |
| --- | --- | --- |
| Revised transparent PNG → Replace Image | Existing isolated preview and one pixel/metadata undo step; same-ratio placement retained | Compare source alpha, crop, rotation, clipping, credit, undo/redo and saved reload; apply only after preview |
| PSD art export | Raster artwork in named groups; saved full composite; physical DPI; empty art layers omitted | Compare the flattened sum of exported children with the composite, including Type, balloons, marks, images, tones and moved panels |
| PSD drawing template | Blank drawing layers in groups with masks | Test an actual external draw into each group, then export with saved composite; do not assume preserved mask editability |
| Simple PSD import | Supported pixel layers keep placement, names, visibility and opacity; nested paths become named groups | Preserve every group through desk normalization and persistence; test order and appearance after the desk is fully ready |
| Complex PSD import | Masks, clipping, effects, adjustments, non-normal blending or folder opacity select saved composite fallback (`psdimport.ts:17`) | Warn clearly; use the composite deliberately; reject missing composite without partial artwork |
| Text/smart objects | Imported as saved pixels when supported, not editable source objects | State the loss of editability independently from visual fidelity |
| PDF | Rasterized page artwork; not original vectors/text | Check source page size/DPI and appearance; no promise of editable content |
| Native `.clip`, `.procreate`, `.kra`, `.af` | No general native-document import established; import kind accepts PDF/PSD/raster | Use vendor export paths and versioned test files; do not imply native format support from static container research |

The `.inkflo` file remains the editable source of truth. A PSD handoff does not preserve Inkflo
layer identities, script links, live balloons, vectors or panel-cut semantics. PNG replacement is
the smaller revision workflow when those Inkflo objects must remain intact.

## Vendor documentation and its boundary

- CSP documents an explicit option for exporting editable text in PSD. That does not mean Inkflo
  currently reads editable PSD text. [Official CSP text export](https://support.clip-studio.com/en-us/faq/articles/20220034)
- Affinity documents PSD accuracy/editability and compatibility choices. Select and record the
  exact settings; do not call a PSD a lossless native-document round trip.
  [Affinity export settings](https://www.affinity.studio/help/sharing-export-settings/)
- Krita documents supported PSD features and the limits of interchange. That is a useful matrix,
  not evidence for a specific file's result in Inkflo.
  [Krita PSD documentation](https://docs.krita.org/en/general_concepts/file_formats/file_psd.html)

## Controlled round-trip corpus

Use original synthetic art, plus student-owned examples only with permission. Every artifact
records application build, exporter settings, dimensions, DPI, SHA-256 and expected content.

| Case | Required observations before accepting the path |
| --- | --- |
| R1: RGBA PNG | Solid colors, 0/25/50/100% alpha, hard/soft edges; preview, cancel, unreadable input, apply, undo, redo, reload; same-ratio placement and different-ratio Fit/Fill |
| R2: Plain PSD | At least two named groups, two layers each, overlap, hidden layer, partial opacity and offset crop. Count and render after preview, settled desk, undo/redo, stored reload and a second export |
| R3: Composite versus layers | Balloons, Type frames, SFX, Artist mark, placed artwork, tone, gutters and moved panel. Same size renderer comparison; assess antialias differences separately from missing objects |
| R4: Drawing template | Draw across group-mask bounds in each native editor; reopen its export; verify fallback warning/composite and preserve the original Inkflo book |
| R5: Unsupported compositing | Clip-to-below, group masks, effects, nested folder opacity and multiply; native composite remains visually correct, and Inkflo explains flattened import before committing |
| R6: Metadata | Page DPI, physical size, pixel bounds, layer order, name, visibility and opacity. Record expected loss of original tool/object editability separately |
| R7: Limits/failure | Large image, missing composite, corrupt PSD, cancel mid-read, book change, undo before save, reload after redo. No partial committed page or silent layer loss |

Run the same corpus through CSP, Affinity and Krita independently; optional Procreate requires an
actual tablet. Do not extrapolate one success to all editors. Color profile/CMYK proofing, template
masks and full native-format fidelity remain unverified.

## Checks completed

- `node --test --test-concurrency=1 e2e/pageimport.e2e.mjs e2e/replace-image.e2e.mjs`: four cases
  passed. They establish their stated UI paths, not exhaustive interchange fidelity.
- Current export/import probe reproduced IQ-2 at fixed resolution, with retained files.
- Current normal import UI reproduced IQ-1 using the existing Affinity artifact, including settled
  desk and flushed reload. This is fresh testing of an existing export, not a fresh Affinity export.
- REA re-read the installed CSP tool database and retained its identity/schema and bounded rows;
  those facts are in the master audit. They do not establish native PSD execution.

**Implementation order:** preserve imported groups first, include Type artwork in PSD layers
second, then run R1–R7 before claiming a dependable external drawing handoff. Research only:
neither defect was fixed in this pass.
