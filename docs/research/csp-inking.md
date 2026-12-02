# Clip Studio Paint: the inking and tool surface, from its own tool database

**Quality qualification, 2026-12-01:** this inventory establishes parameters, not runtime parity
or implementation cost. The [drawing-quality audit](drawing-quality-audit.md) reproduces gaps in
stroke replay, vector width preservation, fill semantics, text and interchange. Use its repair
order and per-topic contracts before acting on the older parity and small-effort judgments below.
In particular, narrow-area fill is not established as a small barrier-map change, and current
fill references are layer flags with explicit placed-image exclusions, not simply a layer type.

2026-11-29 · REA pass on **CSP 5.0.4**. The tool database is a SQLite file the app ships and the
artist's install extends, so the sub-tool catalogue and every parameter default can be read exactly
rather than guessed from the manual.

Reference only. Nothing from CSP ships in inkflo: no brush, tone, material, icon or preset.

## 1. What was read

| Item | Value |
|---|---|
| Installed defaults | `Settings/PAINT/Tool/english/EditImageTool.todb`, 893,952 B, SHA-256 `c06ba91b…7a21a77e` |
| Artist's live copy | `%APPDATA%\CELSYSUserData\…\CLIPStudioPaintVer1_5_0\Tool\EditImageTool.todb`, 7,468,032 B, SHA-256 `3ce09dbe…dc1fbcbe` (adds downloaded materials; same schema) |
| Tables | `Manager`, `Node`, `Variant` (+ `sqlite_sequence`) |
| Counts | 255 tool nodes, 406 variants, `Manager` version 145, `MaxVariantID` 792 |
| `Variant` schema | **~500 columns** — the complete parameter space of every tool, not a brush-only table |
| Evidence | REA `inspect_sqlite_database`, `ev_b3838d6b…` (schema), plus direct row reads |

The data model is worth stating because it is a good one: a **node** is a place in the sub-tool
palette tree (a group or a tool), a **variant** is one complete parameter set a node can switch
between, and the tree points at variants by id. That is how "G-pen" and "Mapping pen" can share a
parameter block while remaining separate entries.

## 2. The catalogue (`observed`)

Node names, by family — this is what CSP considers a drawing tool, in its own words:

| Family | Tools |
|---|---|
| Pen | G-pen, Mapping pen, Turnip pen, Calligraphy, Milli pen |
| Pencil / sketch | Sketch, Noise, Textured pen |
| Brush | Brush, Watercolor, Thick paint, Paint and apply, Textured blender |
| Airbrush | Airbrush, Spray, Sand (for tone scraping), Running color spray, Droplet |
| Eraser | Eraser (Hard / Soft / Rough / Vector / Multiple layers) |
| Blender | Blend, Blur, Finger tip, Wet bleed blender |
| Fill | Fill (refer only to editing layer / refer other layers), Enclose and fill, Fill leftover, Lasso fill |
| Selection | Auto select (editing layer / all layers / referred layers), Selection area (rectangle, ellipse, lasso, polyline), Selection pen, Erase selection, Shrink selection |
| Figure | Straight line, Curve, Polyline, Continuous curve, Lasso fill, Rectangle, Ellipse |
| Frame | Frame border (rectangle / polyline), Frame border pen, **Divide frame folder**, **Divide frame border** |
| Balloon | Balloon, Ellipse balloon, Curve balloon, Rounded balloon, Rectangle balloon, Rough rounded balloon, Balloon pen, Balloon tail, Thought balloon tail, Circular text |
| Text | Text (three nodes; one carries a variant), Circular text |
| Vector correction | Correct line (Control point, Pinch vector line, Simplify vector line, Connect vector lines, Adjust line width) |
| Ruler | Linear, Curve, Figure, Ruler pen, Special ruler, Guide |
| Operation | Object, Select layer, Move layer |
| Eyedropper | Pick displayed color, Pick color from layer |
| Decoration | Tone-pattern tools (Gauze, Cross-hatching, Hatching and sand) |

Two things stand out for a comic app: the **frame** family is a first-class tool group, and the
**balloon** family is a drawing tool, not a lettering dialog. inkflo treats panels as derived
geometry and balloons as lettering; both are defensible, but CSP's split is why a CSP artist can draw
a balloon and its tail with the same gesture as an ink line.

## 3. The inking pen (`observed`)

Variant 6, "G-pen", 88 non-default columns. The set that matters for a comic inker:

| Parameter | Value | inkflo equivalent |
|---|---|---|
| `BrushSize` | 10.0 px | `BrushSettings.size` |
| `Opacity`, `BrushFlow`, `BrushHardness` | 100 / 100 / 100 | `opacity`, `flow`, `hardness` |
| `BrushInterval` (10.0), `BrushAutoIntervalType` 2 | spacing 10, auto | `spacing` |
| `AntiAlias` 2 | on | `antialias` |
| `FlickerReduction` 6, `FlickerReductionBySpeed` 1 | the stabiliser | `InputFilter.stabilize/motion` |
| `Stickness` 4 | the "sticky" pull toward the line | part of pulled-string mode |
| `BrushAdjustVelocity` 1 | speed-dependent width | `velocity` / taper |
| `BrushInLength/Ratio` 20 / 30, `BrushOutLength/Ratio` 20 / 30 | tapered entry and exit | `taperIn/taperOut` |
| `BrushVectorMagnetPower` 30, `BrushEnableSnap` 1 | vector line magnet | `magnetic.ts` reach |
| `TextureDensity` 50, `TextureScale` 100 | paper grain | `paperassets.ts` |
| `BrushMixColor/Alpha` 50, `BrushMixColorExtension` 10 | colour mixing | wet mix |

That is a **parity check, not a gap**: inkflo's brush schema covers the same ground, and the two
places CSP goes further — a dual brush and a water edge — are argued down in §4.

## 4. Two controls inkflo does not have

### Dual brush

`UseDualBrush` plus ~50 `Dual*` columns (size, flow, hardness, interval, rotation, spray, texture,
pattern). A second brush modulates the first's opacity — the "grainy ink" effect without a custom
texture. **Decision: skip.** It doubles the brush engine's state for an effect inkflo can get from a
paper texture, and no inkflo preset needs it.

### Water edge

`BrushWaterEdgeRadius` 3.0, `...AlphaPower` 20, `...ValuePower`, `...AfterDrag`, `...Blur`. A dark
rim that builds at the stroke edge as paint pools. Procreate's "wet edges" is the same idea
(Procreate row A7). **Decision: take as a Print Look module, not a brush parameter.** It belongs
with the halftone and paper grain (`render/tone.ts`), where it can be applied to a finished ink
layer and undone, rather than being baked into every dab. (S)

## 5. Fill, and the closure question (`observed`)

| Variant | Parameters |
|---|---|
| 20 — refer only to editing layer | `FillAntiAlias` 1, `FillNotReferDraft` 1, `FillNotReferPaper` 1, `FillUseCloseGap` 1, `FillCloseGap` 2.0, `FillSoakIntoNarrowArea` 1, `FillExpandLength` 10.0, `FillExpandType` 2, `FillColorMargin` 10.0, `FillContinuousPixel` 1 |
| 21 — refer other layers | the above plus `FillReferMultiLayer` 1, `FillUseExpand` 1 |

Against `engine/fill/fill.ts` (`threshold`, `gap`, `under`):

| CSP control | inkflo | Verdict |
|---|---|---|
| `FillUseCloseGap` + `FillCloseGap` 2.0 | `gap` 4 px, distance-limited barrier | parity |
| `FillSoakIntoNarrowArea` | none — a sliver narrower than the line stays unpainted | **gap, worth closing** |
| `FillExpandLength` 10 + `FillExpandType` + `FillColorMargin` 10 | `grow` −0.02…+0.02 in, exposed in the fill bar | parity; `FillColorMargin` has no twin |
| `FillContinuousPixel` | always contiguous | parity |
| `FillReferMultiLayer` | fill references one layer type (`fillRef`) | partial |
| `FillNotReferText / Draft / Paper / Locked` | inkflo references by layer *type*, not by exclusion | parity by a different rule |

The one that changes what a page looks like is **soak into narrow area**: it is the difference
between a fill that leaves white specks in tight hatching and one that closes them. It is a small
change to the same barrier map, not a new algorithm. (S)

## 6. Frame border and divide (`observed`)

Frame variants 42 (rectangle) and 43 (polyline) carry
`ComicFrameMakeBaseLayer` 1, `ComicFrameMakeFillLayer` 1, `ComicFrameDrawLine` 1,
`ShapeSnapInnerFrame` 1, `ShapeLockAngleStep` 45, `FixedShapeRoundSize` 60.

The divide tools expose only a handful of parameters, and they are the interesting ones:

| Variant | Parameter | Value |
|---|---|---|
| 493 — Divide frame folder | `CutFrameHorizontalGap` / `CutFrameVerticalGap` | 20.0 / 50.0 |
| 495 — Divide frame border | + `CutFrameCutFolderType` | 2 |

So a divide puts a **gutter with independent horizontal and vertical widths** between the resulting
panels, and the two widths differ by default. inkflo has one `gutter` value in `PageLayout`
(`geom/carve.ts`, `DEFAULT_LAYOUT`) and paints one band along every cut.

**Decision: add `gutterX`/`gutterY`, defaulting to the current value.** It is a layout field and a
UI pair, not a new carve algorithm — the band width is already a parameter of `insetPanel` and the
gutter render. This is the cheapest visible accuracy win in the whole pass: vertical gutters on a
comic page really are wider than horizontal ones, because the eye reads the tier break first. (S)

CSP's divide also builds a **frame folder** (the resulting panels become folders containing the
frame). inkflo derives panels from cuts and never materialises them, which is the stricter model and
should stay.

## 7. Balloons (`observed`)

| Variant | Parameters |
|---|---|
| 154 — Ellipse balloon | `ShapeStrokeAndFillType` 2, `ShapeFillColor` white, `BalloonInsertType` 1, `BalloonFillOpacity` 100, `BalloonUniteText` 1 |
| 161 — Curve balloon | same shape/fill block, `PolylineCurveKind` 1, `BalloonUniteText` 1 |
| 163 — Balloon pen | freehand version; `BrushUseRevision` 1, revision 8, in/out taper 20/30 |
| 157 — Balloon tail | `BalloonTailWidth` 20.0 |
| 159 — Thought balloon tail | `BalloonTailType` 1, `BalloonTailWidth` 30.0 |

`BalloonUniteText` is the model statement: **the balloon owns its text**. That is exactly inkflo's
`Letter.cap` model, and inkflo is already ahead on tails — `TailJoin` offers merged, seam, bubbles,
lightning and none, with taper, tip, count, size, shrink, zigs, amp and line ranges
(`engine/lettering/spec.ts`), where CSP exposes a width and a thought flag.

**Decision: no change.** The one thing to check is whether inkflo's thought tail reads as a chain of
bubbles at small sizes; CSP's default width 30 vs 20 suggests the thought tail wants to be wider.

## 8. Text (`observed`)

`Layer` carries a full type-setting block: `TextFontUniqueName`, `TextFontName`, `TextFontSize`,
`TextFontStyle`, `TextLineSpace` + `TextLineSpacePercent` + `TextLineSpaceType`, `TextAlignment`,
`TextVertical`, `TextTateChuYoko`, `TextRuby*` (7 columns), `TextTsume`, `TextHorizontalRatio`,
`TextVerticalRatio`, `TextEdge*`, `TextBackground*`, `TextWrapping`, `TextLayoutCircular*`,
`TextKerningMethod`, `TextStandardLigature`, `TextContextualAlternate`.

inkflo's lettering spec (`engine/lettering/spec.ts`, `styles.ts`) covers font, size, leading,
alignment, tracking and copyfit; ruby, tsume, edge/outline and circular text are not there. Only
**text edge (outline)** is likely to matter to a comic page with white-on-black lettering; circular
text is a logo feature. **Decision: no change now; revisit edge/outline if a style asks for it.**

## 9. What is worth adding

| # | What | Why | Size | Where |
|---|---|---|---|---|
| IN1 | **Fill: soak into narrow areas** | closes the white specks hatching leaves behind, the most visible fill defect on a real page | S | `engine/fill/fill.ts` barrier map |
| IN2 | **Gutter X/Y** | CSP's own divide defaults differ 20 vs 50; inkflo has one value | S | `geom/carve.ts` `PageLayout`, gutter render, Layout desk |
| IN3 | **Water edge as a Print Look** | a pooled dark rim, applied to a finished layer, undoable | S–M | `render/tone.ts`, Print desk |
| IN4 | **Vector line clean-up as one action** | `Simplify vector line`, `Pinch vector line`, `Connect vector lines` are separate tools in CSP; inkflo has the functions, each behind its own control | S | `draw/vectoredit.ts` (`simplify`, `smooth`, `brushWidth`), Draw desk |

Not taken: dual brush, the ~90 animation columns in `Variant`, 3D object parameters, perspective
ruler families, `Stream*` (parallel/concentric line) tools, material/tone scraping tools.

## 10. Unknowns

- `FlickerReduction` and `Stickness` are named, not defined; their curves were not decoded. The
  mapping to inkflo's `InputFilter` is by intent, not by measured response.
- `FillExpandType` 2 and `FillColorMargin` 10 are read from defaults; what the type enum means needs
  the running app.
- `CutFrameCutFolderType` 2 is not interpreted. It plausibly selects what the divide does with the
  folder it creates.
- Defaults above are the **shipped English set**. The artist's 7.4 MB copy extends the catalogue
  with downloaded material tools; it does not change the schema.

## 11. Reproduce

```powershell
# schema and counts
rea inspect_sqlite_database --path "<install>\Settings\PAINT\Tool\english\EditImageTool.todb" --schema database
```

or, without REA, `sqlite3` read-only against a **copy** of the file (the install copy is opened
read-only by the app on launch):

```sql
select count(*) from Node;                       -- 255
select count(*) from Variant;                    -- 406
select NodeName, NodeVariantID from Node where NodeName like '%ame%';   -- frame tools
select * from Variant where VariantID in (6,20,21,42,43,154,157,159,161,163,493,495);
```
