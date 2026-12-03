# Tablet drawing workspace polish

2026-12-02. First implementation pass from the [CSP tablet behavior contracts](csp-tablet-ux.md).
Inkflo keeps its own controls, typography, rendering, storage and history. No vendor code or assets
are included.

## Student workflow

In Simple or Focus, **Layers** stays in a fixed corner below the tool rail. It remains available
when the context options scroll. Its readout names a pinned layer or selected placed image and
reports hidden, locked, alpha-locked and clipped state. With automatic targeting it says
**Panel under pen**, since the destination can change as the student draws.

Layers opens the existing layer controls: names, visibility, locks, clipping, reorder, duplicate
and group controls still use the existing book history. **Done** closes the surface and returns
focus to Layers. A selected placed image exposes **Replace image** there, using the existing
preview and cancellation behavior.

Layer rows have a direct delete button. Selected images also expose **Delete image** in Layers
and their inspector. **Delete/Backspace** delete the selected layer or image after confirmation;
text-field editing keeps those keys. Cancel changes nothing, and one undo restores pixels and
metadata. Layer/group locks are checked both before and after confirmation. An active line or
paint selection is not interpreted as permission to delete its entire layer.

Display → Handedness mirrors the tool rail, Layers, brush sidebar, inspector and state strip in
Simple/Focus. Brush controls stay opposite the tool rail. Tool menus open inward. Studio retains
its docked layout. Switching layout closes Display and leaves the drawing desk mounted.

## Verification boundary

`e2e/tablet-workspace.e2e.mjs` covers:

- Studio → Simple → Focus → Studio with real painted pixels, a selected vector line, pinned layer,
  non-default brush size/opacity, zoom and rotation. The canvas stays mounted and layout changes
  add no undo step. Redo restores the original content and saved reload retains the layout,
  brush preferences and artwork. Selection and view are checked within the session.
- Both handed layouts at 1024 × 768 and 768 × 1024. Layers and the current tool have reachable
  44 px targets; Layers stays reachable after scrolling options. Done returns focus without a
  canvas edit; alpha lock and clipping status update and obey undo. Tool menus open inward.
  Focus auto-hide removes the Layers control from the tab order and keyboard input restores it.
- Selecting a transparent image and opening Replace Image from Simple Layers, previewing it,
  then cancelling with pixels and metadata intact.

These are Chromium checks with touch-capable emulation. Real stylus pressure, palm rejection,
hand occlusion, Safari keyboard behavior and drawing latency require a physical classroom tablet.
This pass changes access and layout; it does not claim CSP brush or tablet parity. Fill, legacy
vector-width simplification, lettering and import fidelity retain the separate repair order in
the [drawing-quality audit](drawing-quality-audit.md).

`e2e/delete-layers.e2e.mjs` adds four browser regressions for deletion, including selected-layer
shortcuts inside and outside Layers, a direct touch action in Simple, typing Backspace in image
credit, cancellation, late lock changes, pixel restoration with undo/redo, and saved deletion.
