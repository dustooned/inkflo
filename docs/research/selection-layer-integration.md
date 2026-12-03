# Selection and layer workflow integration

2026-12-02. First implementation from the [Affinity/CSP study](selection-layer-fundamentals.md),
building on PR #15's tablet/deletion work. Uses Inkflo's renderer, selection engines, document,
storage and history. No vendor code or assets are included.

## Existing capability versus missing workflow

Inkflo already had rectangle/ellipse/freehand/polygon/magnetic selection, colour selection,
add/subtract/invert/feather, numeric transforms, rotation/flips, free/distort/warp and Apply/Cancel.
They were distributed across rail flyouts, Transform → Selection, Arrange and More. The missing
pieces addressed here are a distinct canvas layer picker, renderer-ordered overlap selection,
guarded cross-panel transfer, and customizable built-in canvas commands.

## Student workflows

- **Select ▾** exposes Pick layer, rectangle/ellipse marquee, polygon, freehand/magnetic lasso,
  magic wand (colour), and whole-layer transform. Marquee/wand operate on painted layers; Select
  lines edits vectors. Placed PNGs transform through image placement. Magic wand exposes tolerance,
  contiguous pixels and **Transform selection** to finish choosing colours. Apply/Cancel and
  Close polygon receive overflow priority.
- **Pick layer** appears in the rail, including Simple. Tap artwork to pin its layer, outline it
  on the canvas and identify it in Layers. This creates no document edit. Automatic picking skips
  locks. Right-click offers underlying layers, including locked layers for inspection. Stack numbers
  distinguish identical names. The top twelve candidates are listed, with full Layers access for
  larger stacks. Sampling uses the existing renderer with alpha, masks, clipping and panel transforms.
- **Layers** exposes Transform / Move to panel / Duplicate beside a pinned layer and in its options.
  Narrow Studio rows give layer names their own line beside the options button, with icon controls
  below, instead of squeezing names between every control.
- **Right-click** offers contextual transform, duplicate, transfer and delete. More layer actions
  contains rename, visibility and lock. Copy/Paste/Undo/Redo remain available; secondary view/export
  options are grouped. Commands use stable IDs and shared history. Changing selection through the
  new commands refuses to discard a pending pixel transform.
- **Customize quick actions…** (right-click or Actions) selects/orders up to eight built-in commands.
  Save persists device preferences; Cancel discards the draft; Restore defaults resets the draft.
  Unknown/duplicate stored IDs are filtered. This adds no book undo step and does not run scripts.

## Transfer contract

**Move to panel…** previews a destination with **Centre in destination** / **Keep page position**.
It puts the same layer ID on top of the destination stack. Credit, visibility and layer metadata
remain. Destination clipping and opacity apply. Keep page position may hide art outside that panel,
which the dialog explains and previews.

Cancel leaves live groups/pixels unchanged. Apply records ownership, geometry and pixel translation
as one Studio command. Raster translations append the existing pixel-transform operation after
captured strokes, retaining tilt/timing and brush grain before translation. The live canvas object
is retained for older pixel history. Late document changes or locks invalidate Apply.

Supported cases include ordinary untransformed ownership changes, centred plain paint, images and
plain vectors, plus supported image/vector similarity rebasing. The planner refuses replayable
fill/reference dependencies, clipping chains, sibling screentone-mask dependencies, changed tone phase, unsupported vector styles,
sheared/reflected images and raster moves that cut pixels off-page. The reason is visible and Apply
is disabled. Multi-layer/dependency transfer, a general bake-to-artwork fallback and arbitrary
affine raster rebasing remain follow-ups; the app does not silently flatten editable artwork.

## Verification boundary

The new browser corpus verifies overlapping raster/vector/transparent-PNG picking; transparent
corners; locks; clip-to-base; moved/rotated panels and opaque panel paper; identical names; contextual duplication with independent
pixels; rename/visibility history; isolated transfer preview/Cancel; stable IDs; original stroke
channels; atomic pixel/group undo/redo; saved reload; and identical pixels after Rebuild from strokes.
It also checks a visible fill-transfer refusal, polygon and wand access, recorded colour-selection
transform metadata, pending-transform protection, and quick-menu Save/reload/Cancel without a
document edit. Thirteen planner unit cases cover affine math, metadata, dependencies and guards,
including empty raster moves that must not acquire a replay operation.

This does not establish Affinity/CSP parity. Physical stylus/palm behavior, native picking thresholds,
multi-layer transfer, wand editing of imported PNG pixels without rasterization, and arbitrary user
macros remain open. The source study distinguishes shipped-artifact facts, official documentation
and Inkflo design decisions; its contracts are broader than this first implementation.
