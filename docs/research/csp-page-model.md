# Clip Studio Paint: the document model, from `.clip` files

2026-11-29 · REA pass on **CSP 5.0.4** (`C:\Program Files\CELSYS\CLIP STUDIO 1.5\CLIP STUDIO PAINT`,
`CLIPStudioPaint.exe` 93,357,664 B, SHA-256 `11a8ceab…3b93e0b89`) and two documents saved by it.
Reference only: no file, icon, tone or bitmap from these documents ships in inkflo.

The earlier pass ([csp-simple-mode.md](csp-simple-mode.md)) read the *interface* CSP ships on
Windows. This one reads the *document model* a comic page is stored as, and asks only one thing:
which parts of that model does inkflo not already have, and which of those are worth adding?

## 1. What was read

| Item | Value |
|---|---|
| Binary | `CLIPStudioPaint.exe`, SHA-256 `11a8ceab708dfac1efea4b85d9febc52a7de8a5e8c37de59cc17dc53b93e0b89` |
| Document A | `…20260611170714MT_FCC_07232026.clip`, 17,412,557 B, SHA-256 `22c6508a…66935b19` — a syndicated strip, 13.27 × 4.27 in |
| Document B | `…20260626182851MT_Sunday_08092026_Cave_Safety_Sunday.clip`, 19,551,539 B, SHA-256 `10b2ac55…790ab4e27` — a Sunday page, 13.27 × 9.27 in |
| Tool database | `Settings/PAINT/Tool/english/EditImageTool.todb`, 893,952 B, SHA-256 `c06ba91b…7a21a77e` (SQLite; see [csp-inking.md](csp-inking.md)) |
| Method | chunk parser over the `.clip` container, then REA `inspect_sqlite_database` on the extracted database |

Sources are the artist's own saved documents on this machine. Only schema, flags and geometry are
reported — no drawing, no lettering text, no layer pixels.

Evidence: container and tables are `observed`; enum meanings inferred from which columns are set
are marked `inferred`; anything needing the running app is `unknown`.

## 2. The container (`observed`)

A `.clip` is a tag–size–payload chain, not a ZIP:

```
0   "CSFCHUNK"
8   uint64be  file size
16  uint64be  24                    ← offset of the first chunk
24  repeat: tag[8] · uint64be size · payload[size]
```

Document A has 37 chunks: one `CHNKHead`, 34 `CHNKExta`, one `CHNKSQLi`, one `CHNKFoot` (size 0).
The chain consumes the file exactly (17,412,557 B at the last byte), so the layout is a complete
parse, not a signature scan.
`CHNKSQLi` is a complete SQLite 3 database (839,680 B in A; 1,556,480 B in B). `CHNKExta` payloads are
the bulk data: each begins with the ASCII prefix `extrnlid` and a 32-hex id, and the database refers
to them by that string — a `VectorObjectList.VectorData` is exactly 40 bytes of `extrnlid…`. So the
model is "SQLite index + content-addressed side chunks", the same shape inkflo's own
`book.json` + content-addressed page assets already has.

Reproduce with `.rea-work/csp-page-model/clip_extract.py <file.clip>` (lists chunks) and
`python … clip_extract.py <file.clip> CHNKSQLi out.db`.

## 3. The tables that matter (`observed`)

25 tables in document A. Seven carry the page model:

| Table | Cols | What it is |
|---|---|---|
| `Project` | 57 | the book: page defaults, crop frame, safe margins, template, time-lapse flags |
| `Canvas` | 56 | the page: size, resolution, channels, crop frame, grid, work time |
| `Layer` | 87 | the layer tree, typed by flags; frame-border, balloon and text fields live here |
| `Mipmap` / `Offscreen` | 6 / 6 | raster caches; `Offscreen.BlockData` is a 40-byte `extrnlid` ref |
| `VectorObjectList` | 5 | one row per vector object, value is an `extrnlid` ref |
| `BrushStyle` / `FillStyle` | 71 / 8 | per-layer brush and fill state, addressed by `MainId` |
| `LayerComp`, `RulerGuide`, `SpecialRulerManager`, `AnimationCutBank` | — | versions, guides, animation; all optional |

`ParamScheme` (TableName/LabelName/DataType) is the app's own data dictionary: 199 labels for
`Layer`, 134 for `Canvas`, 92 for `Project`. It names columns, not enums.

### The page frame

Both documents carry the print frame on **both** `Project` (default for new pages) and `Canvas`
(this page). Document B:

| Field | Value | Meaning |
|---|---|---|
| `CanvasWidth/Height` | 13.27 × 9.27 in | canvas, in `CanvasUnit` 3 |
| `CanvasResolution` | 600 | dpi |
| `CanvasChannelBytes` | 1 | 8-bit, one channel |
| `CanvasChannelOrder` | 33 | monochrome, black + white checked |
| `DefaultPageToneLine` | 60 | the mono tone-line setting |
| `CropFrameWidth/Height` | 13.25 × 9.25 | the trim |
| `CropFrameDitch` | 0.01 | gap between trim and the crop line |
| `CropFrameInnerWidth/Height` | 13.0 × 9.0 | the inner frame; the separate `SafeMargin*` columns are unset on this page |
| `CropFrameDesignationType` | 1 | frame specified by size, not by margins |
| `CropFrameShow`, `SafeFrameShow` | 1 | both overlays on |

That is a **four-ring model**: canvas ⊃ trim ⊃ (ditch) ⊃ outer crop line, with an inner frame and
optional safe margins alongside. It matches inkflo's `PrintSpec` (`bleed`, `safe`) except for two
things inkflo does not store per page: the **ditch** (the visible gap between trim and crop mark) and
the **canvas = trim + bleed** relation, which inkflo derives from book-wide bleed instead.

### The layer flags (`observed`, meanings `inferred`)

`LayerType` is not an enum of purposes; it is a bitfield of what storage a layer has. Values seen
across both documents, with the layers that carry them:

| `LayerType` | Seen on | Inferred meaning |
|---|---|---|
| `1` | ordinary raster layers (`pencils`, `lines`, `Guide`) | raster content |
| `3` | two layers with non-zero `LayerOffsetX/Y` | raster + vector (bits 1 and 2) — a vector layer with its raster cache |
| `256` | the root folder (empty name, `LayerFolder=1`) | folder |
| `1584` | `Paper` only | the paper layer (special) |
| `0` | `Frame 1`, text layers, reference images | no raster/vector cache of its own; the type is carried by side columns |

Purpose therefore lives in side columns, not in the type:

- **Frame border**: `ComicFrameLineMipmap` set (135 on A's `Frame 1`, 80 on B's) with
  `VectorNormalType=3` and a `VectorNormalBalloonIndex`. A frame is a vector object that keeps its own
  raster line cache — the cache is what makes an unselected frame cheap to draw.
- **Text**: two kinds share `TextLayerType`. `1` is balloon text: `TextLayerString` (UTF-8 blob),
  `TextLayerAttributes` (989 B in B) and a `VectorNormalBalloonIndex` pointing at a balloon object
  (32–42 in B, one per speech balloon). `0` is free text with no balloon index — the date stamp and
  the copyright line. In CSP a lettered balloon is **a balloon object that owns its text**, not a
  text box floating above a shape.
- **Placed image**: a layer with `LayerOffsetX/Y` set and no cache of its own; `MaterialContentType`
  is the likely marker, but this pass did not isolate it (`unknown`).

### Multi-page

A `.clip` is one page: one `Canvas` row. Pages live one level up, in the project/story layer that
CSP commands address rather than in the page file. The command catalogue is the evidence
([csp-ui-and-palettes.md](csp-ui-and-palettes.md) §4): 75 `page*` commands including `pagecopy`,
`pagedelete`, `pagecombine`, `pagenext`, `pageprevious`, `pagefirst`, `pagechangepagesetting`,
`pagechangeprojectsetting`, `pageexport`, and 15 `pagebookbinding*` commands (EPUB, KDP, print
export, 3D preview, cover swap). So the model is **Project → pages → canvas**, with binding/export
as a project-level concern — the same three levels as inkflo's `Book → Page → Cut`.

## 4. What inkflo already has

Checked against `src/` at this read, not against the plan:

| CSP model | inkflo | Verdict |
|---|---|---|
| Project with page defaults | `Book` + `DEFAULT_TRIM` + `PrintSpec` | parity, one level flatter |
| Page with size/resolution | `Page.widthIn/heightIn`, `doc/schema.ts` | parity |
| Trim / bleed / safe | `geom/printkinds.ts` (`bleed`, `safe`), `geom/preflight.ts` | parity |
| Frame border as vector + line cache | `geom/carve.ts` derives panels from cuts; `render/page.ts` draws borders | parity by a different route |
| Balloon owning its text | `Letter` with `cap` + `tails` (`doc/model.ts`, `engine/lettering/spec.ts`) | parity |
| Text bound to balloon | `Letter.cap` text is the balloon's text | parity |
| Layer type purposes | `LayerType` is pencil / ink / colour / tone / reference | stricter than CSP, fine |
| Per-layer brush/fill state | per-stroke `BrushSettings`, `Fill` records | parity, finer grain |
| Paper layer | `Page` background + `GroupKind: background` | parity |

## 5. What is worth adding

Only four things survived the "does inkflo already do this?" test. All are small and land in
existing modules.

| # | What | Why it is not already there | Size | Where |
|---|---|---|---|---|
| PM1 | **Per-page print override** (trim, bleed, safe, canvas) | print is book-wide today, so a cover or a spread cannot differ from an interior page | S | `doc/model.ts` `Page`, `geom/printkinds.ts` `printOf` |
| PM2 | **Crop ditch** — the gap between trim and crop line, shown and exported | `render/marks.ts` draws marks at the trim; CSP keeps an explicit gap | S | `geom/printkinds.ts` `PrintSpec`, `render/marks.ts` |
| PM3 | **Merge ditch for spreads** — the extra gap where two pages meet | inkflo imposes spreads but has no per-spread gap value | S | `geom/printkinds.ts` (`bookletSheets`, `coverLayout`) |
| PM4 | **Page-level mono settings** (tone line, black/white check) surfaced as a page property | inkflo has tone per layer, but no page declaration "this page is mono" | S | `Page`, `render/tone.ts` |

Deliberately **not** taken: the `LayerType` bitfield (inkflo's purpose enum is clearer), external
`extrnlid` chunk references (inkflo's zip + content-addressed assets is the same idea and already
works), layer comps, the story editor, collaboration, and the book-binding exporters (EPUB/KDP) —
those are a publishing product, not this app, unless [PUBLISH-KIT-PLAN.md](../PUBLISH-KIT-PLAN.md)
says otherwise.

## 6. Unknowns

- Whether `CropFrameDitch` is drawn as a second line or as a gap in one line — needs the running app
  or an exported page with marks.
- `DefaultPageToneLine` 60 is read as the mono tone-line setting from the surrounding column names;
  its unit and effect are `inferred`.
- How a balloon's tail attaches and reflows is in the vector object payload (`CHNKExta`), which this
  pass did not decode. The parameters CSP exposes for it are in [csp-inking.md](csp-inking.md) §5.
- The page/story layer is only observed through commands, not through a saved multi-page container.

## 7. Reproduce

```powershell
cd beta
python .rea-work\csp-page-model\clip_chunks.py  "<file.clip>"          # tags, offsets, sizes
python .rea-work\csp-page-model\clip_extract.py "<file.clip>"          # chunk table
python .rea-work\csp-page-model\clip_extract.py "<file.clip>" CHNKSQLi out.db
# then: REA inspect_sqlite_database on out.db, schema_scope "database"
```

Scripts live in `beta/.rea-work/csp-page-model/`; extracted databases are written to a temp
directory and are not committed.
