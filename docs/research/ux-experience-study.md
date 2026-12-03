# Inkflo: easier comic-making through clearer interaction

2026-12-02 · Comparative REA and source study: Procreate, Clip Studio Paint, Affinity and 2Dope.

## Decision

Keep Inkflo's comics structure. Simplify the relationship between **where I am**, **what I am
doing**, **what it will affect**, and **how I finish or get back**. More hidden controls alone
will not solve navigation. A smaller stable set of controls, precise target feedback and temporary
tool detail are the strongest directions supported by this study.

This is a research and implementation plan, not a shipped redesign or a claim of usability parity.
The selection and publishing implementations are already on pushed branches; the changes below
should be delivered in small follow-up PRs after those baselines are integrated.

## Scope, identity and evidence

| ID | Evidence / baseline | What it establishes | Boundary |
| --- | --- | --- | --- |
| I1 | Inkflo selection integration `74000f5` | Existing tool, layer, menu and context implementation | Pending PR16, not deployed |
| I2 | Publishing/Easy export `91a2196`, combined here as `24e9e07` | Current export jobs, defaults and mode controls | Separate pushed branch, not deployed |
| I3 | Browser probe of combined build, 1400×900 and 768×1024 | Actual Draw, Select and Export surfaces, accessibility snapshots and screenshots | Fresh fixture, Chromium; no student or physical stylus study |
| P1 | [Procreate interface study](procreate-interface.md), [visual study](procreate-ui-style.md) | Prior shipped-package resources and authored layout geometry | Historical 5.4.x packages; not current iPad runtime measurements |
| C1 | [CSP tablet correction](csp-tablet-ux.md), [palette study](csp-ui-and-palettes.md) | Prior shipped resources, database and platform distinctions | Android workspace inventory does not establish Simple Mode behavior |
| A1 | [Selection fundamentals](selection-layer-fundamentals.md) | Affinity 3.3.3.5004 managed metadata and CSP tool database | Static structure, not observed gesture/drag timing |
| D1 | 2Dope `1d2e5f7`, source read only | Current local workspace, search, navigation and context patterns | Dirty timing/strip/X-sheet/dither work left untouched; no runtime observation |
| W1–W9 | Official pages linked below, refreshed for this study | Documented user-facing workflows | Documentation is not measured usability |

Prior Affinity assembly SHA256: `85a65ce5053e0c6757252e3632e535c21a1a32a5876e39b1847485d0017f5a72`.
Prior CSP tool database SHA256: `c06ba91bf341f099aa5bda1004d05c99d660dbb45c9acd01a9a8d2ef7a21a77e`.
The previous 13-record REA bundle remains under the selection-integration worktree's ignored
`.rea-work/selection-layer-integration/evidence.json`. Do not ship proprietary resources.

Fresh browser evidence is in this worktree's ignored `.rea-work/ux-experience/`: six PNGs,
six accessibility YAML snapshots and `observations.json`. Probe setup creates a fresh empty book
through the existing harness; Select and Export are opened through their real buttons. No existing
book or user browser profile was used. Browser windows were closed after capture.

Retained review samples: [desktop Draw](ux-experience-evidence/1400-draw.png),
[tablet Select](ux-experience-evidence/768-selection.png),
[tablet Easy export](ux-experience-evidence/768-export.png), and
[probe observations](ux-experience-evidence/observations.json). These show Inkflo fixture artwork
only. The full local capture also includes the desktop Select/Export and tablet Draw views.

The REA browser capture attempt rejected unsupported capture fields; a corrected request was
aborted before dispatch. It produced no runtime evidence. I3 is a separate Playwright capture,
not a successful REA browser capture. No vendor native app was launched in this pass.

## What makes the references useful

| Reference | Supported pattern | Inkflo adaptation | Avoid importing |
| --- | --- | --- | --- |
| Procreate | Stable painting/editing groups; size/opacity and Undo/Redo near the canvas (P1, W1) | Keep frequent drawing controls and recovery predictable | Making gestures or unlabeled icons the only route |
| CSP | Essential canvas workspace plus deeper Studio palettes (C1, W3–W4) | Simple defaults with advanced controls available without losing the current edit | Treating modes as different document states or restricting layered export |
| Affinity | Tool/selection changes drive contextual options; hierarchy and selection are related (A1, W5–W7) | One target readout and predictable tool settings; precise pick/area/line distinctions | A second hierarchy of Studios, personas and customizable panel arrangements |
| 2Dope | Tool-on-target readout, named folds and local Find/Show me (D1) | Reuse command catalog/search concepts and explicit recovery | Its whole shell: modes, view submodes and folds can also become complicated |

Procreate's QuickMenu supports a small customizable command surface (W2). Inkflo already has
bounded quick-action preferences. A visible touch entry is more valuable initially than adding
radial interaction. Affinity's iPad Quick Menu is customizable (W8); that does not prove desktop
right-click customization. These platform distinctions must remain explicit.

## Inkflo's present navigation cost

The five desks fit sequential art: Script → Layout → Draw → Caption → Print. Keep these internal
IDs. The complication is the number of simultaneous choices around them:

1. Book/page navigation: Back, page jump, arrows and book view.
2. Task stage: five desks and compact desk navigation.
3. Presentation: Studio, Simple, Focus, auto-hide and interface pin.
4. Tool entry: rail, flyouts, Select, More tools, Actions and right-click.
5. Target: panel under pen, selected layer, paint/vector/image content and group ownership.
6. Layer display scope: Context versus All layers, separately from drawing target.

These mechanisms are verified in `src/ui/desk.ts`, `desks/draw.ts`, `layerspanel.ts` and `prefs.ts`.
The inference is that users must resolve too many independent questions before a simple action.
This is a testable diagnosis, not a measured student failure rate.

Fresh captures show 62 visible buttons on desktop Draw and 29 at tablet portrait; opening Select
adds eight. These are raw DOM-visible counts, including repeated controls and controls behind
modal surfaces, not counts of meaningful choices or an ease-of-use score. Neither viewport had
horizontal document overflow or a captured page error. This does not establish touch comfort.

### Specific friction to address

| Finding | Source / observation | Proposed correction |
| --- | --- | --- |
| Presentation language uses multiple toggle pairs | `desk.ts`: Simple / Studio; Focus layout; Studio layout; Simple / Focus | One Workspace control showing the current presentation; test treating Hide interface as a view state |
| Select mixes targeting, region selection and transformation | `draw.ts` selection launcher; I3 tablet selection screenshot | Group by Choose artwork / Select area / Select lines; Transform follows the chosen target |
| Helper says Pick layer transforms imported images | `draw.ts` selection helper; `pinCanvasLayer` only pins | “Pick a layer to work on it. Select an area to edit pixels. Imported images move as whole artwork.” |
| Layers mixes target and list scope using abstract labels | `layerspanel.ts`: Draw on; Context / All layers | “Draw into: Panel under pen / Selected layer”; “Show layers for: This panel / Whole page” |
| Undo is visible, but operation identity could be clearer | `desk.ts` Undo/Redo and shared history | Expose next operation name accessibly: Undo move layer; do not add history for navigation |
| Task handoffs require finding another desk | Caption and Layout entry points | Add balloon here / Arrange this panel / Review this page, using existing routes and state guards |
| Novices may not know Inkflo's vocabulary | Tools distributed across desks | Local Find tools & help with aliases and a Show me result |

PR15/16 already add visible Undo/Redo, readable layer controls, delete actions, handed layouts,
selection access, alpha-aware layer picking, quick-action customization and previewed transfer.
Do not re-list those as absent features. The Easy export branch also already applies progressive
disclosure. The next pass should align the remaining surfaces with those improvements.

## Proposed interaction contract

Keep four predictable areas in each presentation:

- **Page navigation:** book/page identity, pages and recovery; same location across desks.
- **Comic tasks:** the five stages remain recognizable. Test display labels Panels, Letter and
  Publish alongside existing Layout, Caption and Print before changing production labels.
- **Tool and target:** e.g. “Brush · Panel 2 / Inks” or “Transform · Background image”. Automatic
  targeting must say “Panel under pen”; show the resolved panel when interaction starts, rather
  than pretending the destination is permanently pinned.
- **Temporary edit actions:** name the operation and target, with Apply/Cancel in a stable area.
  The smallest supported viewport must keep these reachable without secondary overflow.

The same selected target must drive canvas highlight, Layers and inspector commands. Picking must
not immediately start a destructive edit. Area selection must not silently rasterize imported
images. Unsupported targets should explain why and offer a valid next action.

Popover behavior needs an explicit rule: the outside tap that closes a chooser should not also
paint an accidental stroke. Verify this against present event handling before changing it; an
extra tap could become irritating. Escape should cancel the topmost pending operation first,
then close its temporary surface, with focus restored to the invoking control. Do not silently
discard pending pixel transforms on tool or workspace changes.

### Visual and tactile feel

Preserve Inkflo's warm page and quiet surrounding surfaces; do not copy vendor assets or skins.
Use one active-state treatment and a consistent family of popovers, drawers and dialogs. Keep
tool names available, selected names readable, and disabled controls accompanied by a reason when
it affects the next action. Use 44 CSS px as a proposed touch minimum, then check actual reach and
occlusion on device; historical nib point dimensions are not web ergonomics measurements.

Layer rows should prioritize thumbnail/name/selection and reveal less frequent actions through a
named menu. Keep touch-accessible Transform, Crop, Replace and Move to panel with the selected
image. Avoid permanently presenting every action as a small competing icon.

Motion should explain transitions and respect reduced-motion. Do not prescribe imitation pen
latency, spring constants or animation timing from static evidence. Pen feel, palm rejection,
hand occlusion and pointer-to-pixel latency need physical device testing.

## Build sequence and acceptance

| Slice | Deliverable | Required acceptance / regression boundary |
| --- | --- | --- |
| UX1: target and language | Persistent tool/target state; grouped selection intents; clearer layer scope labels | Canvas, inspector and Layers agree; automatic target labeled honestly; locked/image/vector/paint cases explained; no document migration |
| UX2: workspace and recovery | One Workspace entry, visible return from hidden interface, consistent Apply/Cancel placement | Studio/Simple/hidden transitions retain book/page/view/tool/layer/selection/pending edit; keyboard and touch; presentation changes add no content undo |
| UX3: find and show | Local command/help catalog with aliases and desk/location metadata | Speech bubble→balloon, wand→colour selection, remove image→delete image; search/highlight never applies destructive actions; screen-reader and keyboard usable |
| UX4: comic handoffs | Add balloon here, arrange panel, review and jump to issue | Preserve intended page/panel/view; resolve pending edits explicitly; print issue goes directly to affected caption or panel |
| UX5: visual consistency | Shared states, spacing, popup hierarchy and reduced-motion polish | Portrait/landscape/desktop, both handed layouts, long names, zoom and contrast; common tools remain discoverable |

Start with UX1; it addresses concrete mismatches with a small surface area. Do not start with a
new shell, animation system, generalized docking engine or arbitrary macros. Keep each slice
reviewable and separately undo/history-safe. UX2 needs a presentation-state prototype before
replacing existing controls. UX3 can adapt 2Dope architecture without coupling the two projects.

2Dope source anchors (relative to its beta checkout): `src/ui/paintingworkspace.ts` lines 64–85,
119–145; `src/ui/ask.ts` lines 10–15, 39–43, 47–85, 97–132; `src/core/modes.ts` lines 15–22;
`src/core/workspacelayout.ts` lines 43–54 and 86–91; `src/ui/workspacesettings.ts` lines 4–13,
35–38 and 82–86. These are source observations, not a promise of drop-in compatibility.

## Task study before calling it easier

Use the same comic fixture and instructions on current and proposed UI. Counterbalance order
with novice and returning users; do not teach the new arrangement first and compare it against
an unfamiliar baseline. Record device, presentation, assistance and interruptions.

| Task | Evidence to collect |
| --- | --- |
| Start a two-panel comic; sketch in each panel | First correct action; destination understanding; unintended cross-panel marks |
| Erase, undo and redo a mark | Wrong tool/target; recovery success; visibility of next undo action |
| Select part of a character and transform it | Layer versus pixels confusion; Apply/Cancel discovery; accidental discarded edits |
| Import/replace a transparent PNG, then transfer it | Correct target; preserved state; preview comprehension; undo recovery |
| Add a balloon and resume drawing | Cross-desk wrong turns; retained context; typing versus canvas escape |
| Review reading order and export PDF/backup | Correct output choice; issue location; whether editable backup is understood |
| Hide controls and recover them | Unassisted recovery; discoverability of Layers and Workspace |

Measure completion, first-click correctness, wrong-target edits, backtracking, help use, accidental
marks and successful cancellation, alongside task time and confidence. Compare within device and
experience groups. Set success thresholds after a small baseline pilot, not arbitrary invented
improvements. Any lost artwork, silent rasterization or hidden essential recovery blocks release.

## Source ledger and unresolved questions

- W1: [Procreate interface](https://help.procreate.com/procreate/handbook/interface-gestures/interface).
- W2: [QuickMenu](https://help.procreate.com/procreate/handbook/interface-gestures/quickmenu),
  [gestures](https://help.procreate.com/procreate/handbook/interface-gestures/gestures),
  [accessibility](https://help.procreate.com/procreate/handbook/interface-gestures/accessibility).
- W3: [CSP Simple and Studio](https://help.clip-studio.com/en-us/manual_en/090_tablet/Simple_Mode_and_Studio_Mode.htm).
- W4: [CSP tablet interface](https://help.clip-studio.com/en-us/manual_en/090_tablet/Tablet_interface.htm),
  [Using Simple Mode](https://help.clip-studio.com/en-us/manual_en/090_tablet/Using_Simple_Mode.htm).
- W5: [Affinity context toolbar](https://www.affinity.studio/help/workspace-context-bar/).
- W6: [Selecting](https://www.affinity.studio/help/object-control-select/),
  [Move Tool](https://www.affinity.studio/help/tools-tools-move/),
  [Flood Select](https://www.affinity.studio/help/selections-selections-flood/).
- W7: [Layers](https://www.affinity.studio/help/panels-layers-panel/),
  [Customizing Studios](https://www.affinity.studio/help/workspace-customizing-studios/).
- W8: [Affinity iPad Quick Menu](https://www.affinity.studio/help/workspace-quick-menu-ipad/),
  [Command Controller](https://www.affinity.studio/help/workspace-command-controller/).
- W9: [History](https://www.affinity.studio/help/panels-history-panel/),
  [Preflight](https://www.affinity.studio/help/sharing-preflight/).

Answered: source/navigation inventory, documented vendor patterns, existing integration boundaries,
and a prioritized implementation contract. Partly answered: visual hierarchy and layout fit, from
two browser sizes and empty-book views. Unresolved: real student navigation difficulty, stylus
comfort/latency, accessibility under assistive technology, native drag/gesture thresholds, populated
large-book behavior and whether proposed labels actually reduce confusion. CSP documentation uses
both repeat-tap and double-tap descriptions; do not infer timing. Some Affinity accordions omit
details in text extraction; no hidden steps were inferred. No parity claim is justified yet.
