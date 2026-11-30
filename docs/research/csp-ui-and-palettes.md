# Clip Studio Paint: the palette, command and workspace surface

2026-11-29 · REA pass on **CSP 5.0.4**, reading the shipped workspace presets and the English string
catalogue. Companion to [csp-simple-mode.md](csp-simple-mode.md), which covers the tablet mode
itself; this one enumerates what is *in* a workspace, so the Focus chrome can be judged against a
real reference instead of a memory of one.

Reference only — no palette layout, icon, shortcut table or string list ships in inkflo.

## 1. What was read

Each `.spws` workspace is a SQLite database (nine tables). Twelve languages × two desktop layouts ×
three tablet presets ship in `Settings/PAINT/WorkSpace`.

| Preset | Bytes | Name | Palette kinds | Command bar items | Menu shortcuts | Tool shortcuts |
|---|---|---|---|---|---|---|
| `Android/english/presetAndroid_1.spws` | 196,608 | **Comic** | **47** | 22 | 871 | 252 |
| `Android/english/presetAndroid_0.spws` | 143,360 | Illustration | 47 | 22 | 870 | 258 |
| `Win/english/presetWin_1.spws` | 143,360 | Illustration | **37** | 22 | 882 | 260 |

Tables: `workspaceinfomation`, `workspaceplacement` (one typed binary blob, 49,901 B for Comic),
`workspacepreference`, `workspaceshortcutinfo`, `workspaceshortcutmenu` (one row per command),
`workspaceshortcuttool`, `workspacetoolbaritem` (the command bar), `workspacetoolbardatamode`.

## 2. The 47 palette kinds (`observed`)

37 exist in both; the tablet preset adds ten with an `I` suffix. Grouped by what a page needs:

| Group | Palettes |
|---|---|
| Tool | `tool`, `subtool`, `tooloption`, `toolslider`, `brushsize` |
| Colour | `colorcircle`, `colorslider`, `colorset`, `colorsetI`, `colorhistory`, `colorblend`, `colorguide`, `mix` |
| Layer | `layerorder`, `layerfind`, `layercomp`, `property`, `itembank` |
| Material | `material0`–`material9`, plus `material0I`–`material8I` on tablet |
| View | `navigator`, `subview`, `multiview`, `lighttable`, `memoryinformation` |
| Time | `timeline` |
| Command | `action`, `quickaccess`, `aligndistribute`, `history` |

Counting is worth doing carefully: 37 + 10 = 47, and the ten tablet-only ones are the colour-set
palette and **nine** material banks (`material9` has no `I` twin). The `I` suffix is not documented;
the plausible reading is "interface-scaled variant", i.e. a larger-cell copy of the same palette for
touch, not a different palette.

The set is a good checklist for a Focus mode: it says a touch-first comic UI still surfaces **layer
order, layer find, layer comp, property, item bank, material banks, navigator, sub view, multi view,
light table, history, quick access, align/distribute**. It does not drop the professional panels; it
makes them fewer and bigger.

## 3. The command bar, all 22 items (`observed`)

Identical on desktop and tablet, in this order — so the bar is a *deliberate* small strip, not a
tablet concession:

| # | Command id | Meaning |
|---|---|---|
| 1 | `applicationtilingmenu` | application menu |
| 2 | `filebootclipstudio` | open CLIP STUDIO |
| 3–5 | `filenew`, `fileopen`, `filesave` | new, open, save |
| 6–8 | `filesavemergeimagejpg/png`, `.psd` | export JPG / PNG, save PSD |
| 9–10 | `undo`, `redo` | undo, redo |
| 11–14 | `clear`, `editclearoutofselectarea`, `editpaint`, `transformstretch` | clear, clear outside, fill, scale/rotate |
| 15–17 | `selectdeselect`, `selectinvert`, `selectshow` | deselect, invert, show selection edges |
| 18–20 | `viewsnapruler`, `viewsnapspecialruler`, `viewsnapgrid` | snap to ruler / special ruler / grid |
| 21–22 | `helponlinehowto`, `helponlinesupport` | tutorials, support |

Three observations worth keeping:

1. **Export lives in the bar.** JPG, PNG and PSD are one tap away on a page you are drawing.
2. **The bar is a state strip, not a tool strip.** No tools at all; the tool lives in its own palette.
3. **Snapping is a first-class command, three ways.** Ruler, special ruler and grid each get a
   toggle, because in CSP a ruler is a layer you draw on, not a global setting.

## 4. The command catalogue (`observed`)

`workspaceshortcutmenu` holds **868 distinct commands** in the Windows preset (882 rows — some
commands appear twice). Counting by prefix shows where the interface's weight actually is:

| Prefix / family | Count | What it is |
|---|---|---|
| `window` | 90 | every palette and every show/hide |
| `animation` | 75 | timeline, cels, keyframes |
| `page` | 75 | pages, story, book binding, collaboration |
| `layer` | 101 | layers, folders, comps, LT conversion, 3D |
| `view` | 46 | zoom, rotate, guides, previews |
| `edit` | 45 | clear, fill, transform, align, registration |
| `toolbrush` | 51 | brush parameter nudges as commands |
| `phonebubble` | 42 | **the same palettes as floating bubbles** |
| `toolcomposite` | 35 | composite modes (blend plus erase/replace) as commands |
| `canvas` | 22 | scroll, ruler move/rotate, vanishing-point snaps |
| `select` | 14 | deselect, invert, show edges |
| `export` | 13 | image series, movie, GIF, WebP, vector, Webtoon, timesheet |

Two families are worth reporting because they are architectural:

- **`phonebubble*` (42)** — every palette can be summoned as a bubble on the tablet UI. This is how
  Simple Mode gets 47 palettes onto a 10-inch screen: not a different palette set, the same set with
  a second presentation. inkflo's Studio/Focus split is the same idea; Focus currently removes
  surfaces rather than re-presenting them.
- **`page*` (75)** — `pagecopy`, `pagedelete`, `pagecombine`, `pagefirst`, `pagenext`, `pageprevious`,
  `pagechangepagesetting`, `pagechangeprojectsetting`, `pageexport`, and 15 `pagebookbinding*`
  (EPUB, KDP, print, 3D preview, cover swap). Pages are objects in a project, not files in a folder.

## 5. Wording (`observed`)

From the English catalogue, the layer and frame vocabulary is blunt and good. Selected strings:
`Frame Border`, `Divide frame border quality`, `Combine frames`, `Merge with layer below`,
`Merge selected layers`, `Convert Layer`, `Rasterize`, `Show in All Layers`, `Lock transparent pixels`,
`Clip to Layer Below`, `Create Selection`, `Add Selection`, `Delete Selection`, `Select Overlapping Area`,
`Light table`, `Switch editing target and image on light table`.

The pattern: a command is a verb plus the object it acts on, and a mode is named by its result
("Divide frame border"), not by its gesture. inkflo's menu copy already follows this; the one habit
worth copying is naming the *mode* in the toast as CSP does (`Switched to Simple Mode`).

## 6. What is worth adding

| # | What | Why | Size | Where |
|---|---|---|---|---|
| UI1 | **A command strip for Focus** — the 22-item idea, inkflo's own contents: new/open/save, export, undo/redo, fill, deselect, snap ruler/grid | undo has no visible control today (key or two-finger tap); selection and snap toggles live in different desks | S | `ui/chrome.ts`, `ui/desks/*` |
| UI2 | **Two layout presets per craft** — `Comic` (panel-heavy) and `Illustration` (canvas-heavy), switching which palettes are open at which stage | CSP ships exactly this pair; inkflo ships page templates but no workspace presets | S | `ui/prefs.ts`, `ui/desks/*` |
| UI3 | **Palette coverage check for Focus** — use the 47-kind list as a checklist, not a target | stops Focus from quietly dropping layer find / layer comp / property | S | review task, no code |
| UI4 | **Mode-switch contract** — confirm, reset placement, say so | CSP's own wording is honest about the cost; inkflo's Focus toggle is silent | S | `ui/prefs.ts`, Focus toggle |

Not taken: the bubble presentation (inkflo's popovers already do this on touch), 90 `window` commands
(inkflo has five desks, not thirty palettes), the animation command family, and collaboration.

## 7. Unknowns

- `I` suffix meaning is `inferred` from size and context; no string names it.
- The placement blob is a typed binary tree, not JSON; docked palettes carry zero rects in the
  presets, so only the frame rect and scales are reliable geometry (see
  [csp-simple-mode.md](csp-simple-mode.md) §2).
- Item `name` values in the English Android workspace are Japanese — the workspace is not localised,
  so labels must come from command ids.
- The 868-command list is the *Windows* preset; the tablet preset differs by ~11 commands.

## 8. Reproduce

```powershell
cd beta
python .rea-work\csp-simple\spws.py "<preset>.spws"                 # tables and counts
python .rea-work\csp-simple\palettes.py "<preset>.spws"             # palette kinds, toolbar, shortcuts
python .rea-work\csp-simple\dumpws.py "<copy>.spws"                 # names, items, placement
```

`dumpws.py` writes nothing; the `.spws` copies in `.rea-work/csp-simple/` are git-ignored.
