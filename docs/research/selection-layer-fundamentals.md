# Selection, transforms and layer workflow: Affinity / CSP integration study

Implementation and its explicit limits: [first integration pass](selection-layer-integration.md).

2026-12-02. Source baseline: Inkflo `578ab16` (the pending tablet/deletion pass). This report
records research and integration contracts; it does not claim the proposed UI is already shipped.
Vendor programs and native artwork were not executed or changed. No vendor assets or code are
included in Inkflo.

## What the request means

The student needs four distinct operations: choose a layer under the pointer, select an area
of pixels, select vector strokes, and transform the chosen content. A fifth operation changes
which panel owns a layer. These must be named separately so a marquee never unexpectedly moves
or deletes a complete layer, and moving between panels never silently flattens editable art.

### Existing Inkflo features, verified in source

| Student expectation | Baseline implementation | Actual integration gap |
| --- | --- | --- |
| Rectangle, ellipse, polygon and lasso | `ui/marquee.ts` declares Rectangle, Ellipse, Freehand, Polygon and Magnetic; Polygon closes with an explicit control | Discoverability: variants live behind tool flyouts, and compact layouts hide rail names |
| Regular transform | `ui/transformbox.ts` exposes uniform/free scale, rotation, flip, numeric Arrange controls, Distort and Warp; `ui/rasterselection.ts` has Apply/Cancel | Choosing pixels versus lines versus complete image is unclear; important controls are nested |
| Magic wand | Raster Selection menu has Colour select, tolerance and contiguous selection (`rasterselection.ts`) | A familiar direct entry point is missing; selecting pixels is different from choosing the layer containing them |
| Canvas picking | Select (`Q`) tries vector hits, then paint, then placed images (`desks/draw.ts`); images have their own positioning tool | Picking a whole layer without immediately transforming content needs an explicit mode and synchronized Layers feedback |
| Panel ownership | Layer rows can reorder inside a group; panel grouping comes from anchors (`geom/groups.ts`) | No normal, explicit layer-to-panel transfer action was found in the inspected layer panel and Draw entry points |
| Right-click actions | `desk.ts` already opens a canvas menu with tool choices, copy/paste, undo and view actions | The menu needs a named target, layer operations, and user-chosen shortcuts rather than an unchanging generic list |
| Customization | Device prefs store rail order/hidden tools; gesture preferences cover shortcuts | A bounded menu-command preference can reuse that model; arbitrary script execution is a separate product decision |

The current hit path is not a unified composited-layer picker. It prioritizes vectors before
paint before images, and `paintAt` reverses a flattened visible-layer list. The renderer has
separate masked/over-frame passes. This is a source-backed ordering risk, not a newly measured
runtime failure. Overlap fixtures must establish the resulting behavior.

## Fresh shipped-artifact evidence

**Affinity 3.3.3.5004, Windows:** `Serif.Affinity.dll`, 16,290,312 bytes, SHA-256
`85a65ce5053e0c6757252e3632e535c21a1a32a5876e39b1847485d0017f5a72`, MVID
`3df9b830-eb91-484c-92a5-50e196a2ec88`. Read-only REA PE/CLI metadata and CIL call-site analysis:

- Six-type selection/transform/context inspection:
  `ev_41b786bf2e3065a93b582698545a2e0898c7b453c3eeb49bbd30ed6883c2ce9c`.
  ModifySelection and SelectSampledColour panel Apply/Cancel handlers call their common ToolPanel
  Apply/Cancel methods. TransformPage has X, Y, width, height, rotation and shear parse handlers.
  AffinityContextMenu updates each command's state when opened. Method/call projections:
  `ev_f7a7500139c2517db2c5cbe72e95f8998ea3728f49a98ea19fbe0cbdb5838a62`,
  `ev_8d66a97752c7d9b49889b8a4927c216e31c88920101b8dd03229feaa3bd88a8d`.
- Three-type layer inspection:
  `ev_59eec4c433a8afa211d804557cee984be981e50683bc01b238df1f55f9487c02`.
  LayerView's normal drop dispatcher references DropAbove, DropBelow, DropAsChild, DropAsMask and
  DropAsContent. Its right-button handler checks/updates selected indices before constructing a
  menu. New-selection notifications update the layer-tree selection and consult the setting for
  showing the selection in Layers. These are observed call sites, not execution traces or proof
  of every drag-zone rule. Call projection:
  `ev_670579b7f5079a73a328d365879498272848ea56ad94aa352135ec5cc70546f4`.
- The initial assembly-wide member request exceeded the default representation capacity after
  retaining the 1,650-type inventory (`ev_00fb743bd5309c863dfa230ab9195a7b5ee3640d4db0e6e723f5a911231cf6fd`).
  The exact selected-type follow-ups above completed without that member-coverage limit. The
  partial broad request must not be treated as proof that other capabilities are absent.

**CSP 5.0.4 installed defaults:** `Settings/PAINT/Tool/english/EditImageTool.todb`, 893,952 bytes,
SHA-256 `c06ba91bf341f099aa5bda1004d05c99d660dbb45c9acd01a9a8d2ef7a21a77e`.
The Node schema and complete 255-row selected-column inventory were read afresh:
`ev_2ad24f6b08638721e7eb1f6cb3140822f73ce2ebd416fb0060e023fd4f657124`,
`ev_fdea7358351d810f93b0af295586994fe39e414cad355ee6683ac9317e925618`.
Separate nodes include Object, Select layer, Move layer, Rectangle, Ellipse, Lasso, Polyline,
Auto select and Magnetic lasso. Names and operation codes establish the shipped tool catalogue;
they do not reveal algorithms, visible tablet layout, tolerance equivalence or stylus feel.

Portable local Evidence: `.rea-work/selection-fundamentals/evidence.json` in the research worktree.
No active native analysis target was opened. The bundle contains the complete selected records
and the stated partial-inventory limitation; generated extracts remain ignored by Git.

## Documented interactions, separate from static observations

- Affinity's [Move Tool](https://www.affinity.studio/help/tools-tools-move/) selects layer content
  and exposes moving/resizing/rotation; auto-selection can be enabled or selection can be limited
  to the Layers panel. This supports a clear automatic-pick versus explicit-layer distinction.
- Affinity's [Flood Select](https://www.affinity.studio/help/selections-selections-flood/) creates
  a pixel selection from colour similarity. Tolerance controls similarity; contiguous mode
  restricts it to connected pixels. It is not an object or layer picker.
- Affinity's [Layers panel](https://www.affinity.studio/help/panels-layers-panel/) presents the
  document hierarchy, while [custom shortcuts](https://www.affinity.studio/help/workspace-customizing-shortcuts/)
  map tools and commands globally or per Studio. This does not establish arbitrary customization
  of its canvas right-click menu; Inkflo menu customization below is our design choice.
- CSP's [basic layer operations](https://help.clip-studio.com/en-us/manual_en/180_layers/Basic_operations.htm)
  describe a canvas Select layer tool, the Object tool's layer/object distinction, layer deletion
  from menus and the palette, and restrictions on moving hidden layers. The [Operation settings](https://help.clip-studio.com/en-us/manual_en/810_subtools/O.htm)
  further distinguish handling of transparent areas and which content types can be selected.
- CSP's [Selection Launcher](https://help.clip-studio.com/en-us/manual_en/330_selection/Selection_Launcher.htm)
  puts relevant commands next to a selection. [Quick Access](https://help.clip-studio.com/en-us/manual_en/690_interface/Quick_Access_Palette.htm)
  supports user-chosen sets of tools and commands. Borrowing that principle does not require a
  macro engine or copying CSP's palette arrangement.

These are vendor-documented interactions, not a new native runtime comparison. No native tablet
session, pressure trace or timing measurement was made in this pass.

## Inkflo integration contracts

1. **Selection entry points.** Offer labelled Layer pick, Pixel selection/Transform and Select
   lines paths. Rectangle, Ellipse, Freehand, Polygon and Magnetic must be findable without
   knowing a repeat-click gesture. Expose Colour select/Magic wand with tolerance and contiguous
   controls. Existing shortcuts and advanced transform capabilities stay available.
2. **Canvas layer pick.** One click chooses a stable layer ID without painting or moving anything.
   Show its group/name in Layers and a visible selection indicator. A point containing multiple
   eligible layers offers a deterministic choose-under-pointer list. Respect renderer stack,
   panel clipping/transforms, over-frame placement, clip chains, visibility, opacity and actual
   alpha. Transparent PNG corners and hidden pixels outside a panel must not steal selection.
   Picking a locked layer may reveal it; editing must remain unavailable until unlocked.
3. **Move between panels.** Offer a destination picker labelled with real panel/group names and
   explicit placement semantics. Keeping page position changes ownership/clipping only; centring
   in another panel intentionally changes placement. Reconcile source/destination transforms;
   never merely splice groups and hope geometry matches. Preserve layer ID, pixels, stroke
   channels, credit and editability. Clipping chains must move coherently or be explicitly blocked.
   Unsupported layer types or transforms require a clear refusal, never silent flattening.
4. **One atomic transfer.** Preview never mutates live groups or pixels. Cancel changes nothing.
   Apply is one undo command for membership, order, geometry and pixels together. Undo/redo must
   restore both groups and appearance; a saved reload must retain the destination. Reject stale
   or locked destinations and late source changes before committing.
5. **Context menu.** Right-click identifies the exact target or offers the under-pointer chooser.
   Present a compact set of applicable commands (select/transform, rename, duplicate, move to
   panel, visibility, lock and delete). Reuse existing command/history paths and recompute enabled
   state when opened and before executing. Keyboard and touch must have a labelled equivalent.
6. **Custom quick actions.** Let the user choose/order a bounded catalogue of Inkflo commands.
   Store stable command IDs in device prefs, validate unknown/duplicate IDs, retain defaults and
   offer Reset. Changing the menu is not a content undo edit and must survive reload. A pinned
   action runs the same command and respects the same locks as its normal UI. User scripts and
   multi-step macros are a separate, unimplemented proposal.
7. **Verification corpus.** Include overlapping pixel/vector/PNG layers, duplicate layer names,
   transparent holes, clipped highlights, moved/rotated panels and an off-page source. Test
   select-without-move, cancel, locks, stale targets, one-step undo/redo, saved reload, custom-menu
   persistence and both tablet orientations. Compare rendered pixels where preservation is promised.

## Answered and still open

**Answered:** a substantial existing selection/transform implementation was found; familiar
labels and direct access are real gaps. Fresh artifacts corroborate distinct layer/object/pixel
selection concepts and contextual command surfaces. Official docs explain their user-facing
contracts. The requested cross-panel transfer and customizable quick actions need Inkflo-specific
implementation contracts rather than copying another app's hierarchy.

**Partly answered:** the older Select path's ordering/masking risks are source-backed; a unified
canvas picker needs normal-UI overlap tests. This document does not certify new Inkflo code or
assume that all report contracts are delivered in the first PR.

**Open:** exact Affinity/CSP native picking thresholds, eraser/mask colour edge behavior, native
drag-zone timing, real tablet reach/palm behavior, multi-layer transfer and arbitrary macros.
These are separate comparison or follow-up work, not implied parity claims.
