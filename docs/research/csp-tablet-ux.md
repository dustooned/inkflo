# Clip Studio Paint: tablet drawing experience and Inkflo contracts

2026-12-01. Research only; no Inkflo runtime changes. This pass extends and corrects
[the original package study](csp-simple-mode.md) and [palette inventory](csp-ui-and-palettes.md).

**December 2 integration:** the first [tablet workspace polish](tablet-workspace-polish.md) implements
persistent Layers access and mirrored handedness, and adds a mode-continuity browser regression.
The source observations below retain their December 1 baseline; they are not a description of
the resulting UI. This does not complete the physical-tablet study at the end of this report.

## What the evidence actually establishes

**Observed, shipped artifact:** the installed Windows executable is CSP **5.0.4**, SHA-256
`11a8ceab708dfac1efea4b85d9febc52a7de8a5e8c37de59cc17dc53b93e0b89`.
REA resource inventory `ev_4411e7769b3727552696926f7cab475b55e559b9cb30197cf4ad3b61be4c49b4`
identifies that exact build; it does not decode the tablet UI or observe its execution.

**Observed, workspace data:** REA inspected the installed Android Comic workspace, 196,608 B,
SHA-256 `27a0457db67a02b57d4b0206aa0d5592f2366ad08a9658ac341f61e05a087055`.
Schema evidence: `ev_1f9d2b3e89b2910b26628000ec80a096cbe45f034d660634e165e7ec869e1c84`.
Its toolbar-mode row has `istabletpcdata`, `isslatedevicedata`, and
`isaddedremotecontrollerset` all zero:
`ev_a34b02731030f2e6626c96044f25e793c2aeee3eff4109d7fe53dd55cd6a363a`.
Those field names do not establish a Simple Mode layout. The earlier 47/37 palette and
22-command counts describe workspace inventories, not the visible Simple Mode tool set.

**Observed, Windows UI:** launched the installed app with an empty workspace and inspected
File > Preferences > Interface. Touch Operations and Layout are separate sections. The
reactivation warning belongs to Touch Operations; the tablet-layout checkbox has its own
palette-reset notice. Preferences were cancelled without applying changes. No tablet Simple
Mode session, physical stylus, or multitouch performance was tested.

**Documented, tablet modes:** CELSYS explicitly distinguishes a minimal Simple Mode from a
customizable Studio Mode. A desktop package containing Simple Mode strings does not establish
that Windows exposes the same tablet experience. [Mode comparison](https://help.clip-studio.com/en-us/manual_en/090_tablet/Simple_Mode_and_Studio_Mode.htm)

**Documented, version drift:** CSP **5.2.0 was released December 1, 2026**; mobile rollout awaits
app-store review. The release adds Simple Mode text and layer copy/paste, plus live blend-mode
previews and Simple Mode animation frame-rate control. These are documented features, not
observations of the installed 5.0.4 build. [Versioned release notes](https://www.clipstudio.net/en/dl/release_note/latest/)

Local evidence, bounded string scan, source identities and reproduction notes:
`.rea-work/csp-tablet-ux-2026-12-01/`. The exported REA bundle retains full limitations. Native
function analysis was unavailable because the configured Ghidra Java environment needs JDK 25;
no decompiled implementation was needed for these UI questions.

## Look and feel: the useful distinction

The official screenshots were visually inspected in the browser. They are documentation
illustrations, not screenshots captured from an iPad in this pass.

| Simple Mode reference | Tablet Studio reference |
| --- | --- |
| A large canvas, short tool rail, compact layer thumbnails, bottom brush controls, sparse top actions | Command bar, tool palette, vertical sliders, and a rail of palette launchers |
| Detail appears in temporary controls | More of the workspace remains organized around palettes |

[Official Simple Mode image](https://help.clip-studio.com/en-us/manual_en/images/090_tablet_0002.png)
· [Official tablet Studio image](https://help.clip-studio.com/en-us/manual_en/images/090_tablet_0001.png)

**Inkflo choice:** borrow the hierarchy and progressive disclosure. Keep Inkflo's typography,
icons, palette, panel model and desk organization. Use restrained surface contrast, a clear
active tool/layer, generous touch targets, and space around the artwork. Exact radii, colors,
hit-box dimensions and animation timings cannot be measured reliably from scaled manual images.

## Features expressed as interactions

The following are **documented**, with Inkflo implications explicitly separated below.

| Interaction | CSP contract | Source |
| --- | --- | --- |
| Core drawing controls | Save, undo/redo, tools, color, layers and size/opacity remain directly accessible | [Tablet interface](https://help.clip-studio.com/en-us/manual_en/090_tablet/Tablet_interface.htm) |
| Tool detail | A further tap opens brush choices; touching the canvas dismisses that list | [Drawing workflow](https://help.clip-studio.com/en-us/manual_en/090_tablet/Using_Simple_Mode.htm) |
| Layer detail | Thumbnail rail expands via swipe/double tap; long-press drag reorders; long-press Add imports | [Layer workflow](https://help.clip-studio.com/en-us/manual_en/090_tablet/Using_Simple_Mode.htm) |
| Selection | A bottom launcher exposes shape and add/remove choices | [Selection tutorial](https://tips.clip-studio.com/en-us/articles/9939) |
| Transform | Scale/rotate, ratio control, free transform and mesh are contextual choices | [Transform tutorial](https://tips.clip-studio.com/en-us/articles/9939) |
| Liquify | Selecting the tool again opens mode/strength controls | [Transform tutorial](https://tips.clip-studio.com/en-us/articles/9939) |
| Preview/import | Material placement exposes explicit confirmation and cancellation | [Tablet interface](https://help.clip-studio.com/en-us/manual_en/090_tablet/Tablet_interface.htm) |
| Export | Simple Mode's documented PSD export merges layers; layered PSD uses Studio Mode | [Export workflow](https://help.clip-studio.com/en-us/manual_en/090_tablet/Using_Simple_Mode.htm) |
| New text workflow, 5.2 | Text entry and frame manipulation are distinct phases; different handles wrap, scale, rotate and move; properties appear below | [Official text tutorial](https://tips.clip-studio.com/en-us/articles/17615) |

The 5.2 text tutorial also documents live font selection, numeric inputs alongside sliders,
and visibly unavailable font styles. This is a useful model for exposing Inkflo's existing
lettering controls. It does not establish which gestures are comfortable with a real Pencil.
The generic [unsupported-layer FAQ](https://support.clip-studio.com/en-us/faq/articles/20230037)
must be version-qualified: its older text-layer restriction conflicts with the new 5.2 release.

## Inkflo today: source check, not a new tablet playtest

- `src/ui/prefs.ts` already stores Studio/Simple/Focus, handedness, finger drawing, theme and
  classroom preferences separately from book data.
- `src/ui/desk.ts` already exposes visible undo/redo, document actions, export and view controls.
  Layout changes call `setPrefs`; the view remains mounted. This supports retaining editing
  state, but is not proof every tool and transient operation survives every transition.
- `src/styles/app.css` shares compact chrome between Simple and Focus. The rail remains on the
  right; handedness moves the brush sidebar and offsets the inspector. It does not mirror the
  complete tool/layer arrangement. Compact rail names are hidden.
- `src/ui/imageplacement.ts` now provides Replace Image with an isolated page preview and one
  pixel/metadata undo step. Reuse its apply/cancel pattern for other preview operations.
- The existing build-status sections describe a Simple/Focus UI already implemented. Older matrix
  claims that undo has no button, or Focus chrome does not exist, are stale.

## Prioritized Inkflo behavior contracts

These are **Inkflo choices**, not claims that CSP implements identical state guarantees. Each
proposal should use existing rendering/history/storage and keep student work intact.

| Order | Scope | Acceptance contract |
| --- | --- | --- |
| P1 | Mode continuity | With a selected layer, non-default view, active selection and unsaved stroke, switch Studio → Simple → Studio. Pixels, layer, selection, tool, brush settings, view and undo/redo remain unchanged. The layout preference survives reload. No content undo step and no reset confirmation for a presentation-only switch. |
| P1 | Layers in Simple | The active layer remains identifiable without opening the full inspector. One visible Layers action reveals names, visibility, lock and clipping status; image layers expose Replace Image. Reorder/duplicate uses the book's existing history. Closing the surface restores canvas access. |
| P1 | Handedness and reach | At 1024×768 and 768×1024, both handed layouts keep tools, size/opacity, color, layers and undo reachable without covering the working area. A physical-device pass checks hand occlusion and stylus reach. Mirroring must preserve the page/view and active tool. |
| P1 | Gesture discoverability | Visible undo/redo and explicit tool options remain available alongside gestures. First use explains gesture alternatives. Turning finger drawing off preserves navigation. A second finger must not leave an accidental ink mark or interrupted undo transaction. |
| P2 | Contextual selection/transform | Selection state names its operation; shape/add/subtract, transform, deselect and apply/cancel remain reachable on touch. A preview cancels without changing artwork and commits through the existing undo contract. No control depends solely on hover. |
| P2 | Text on tablets | Separate typing from frame placement. Wrapping, font size and rotation are unambiguous; the on-screen keyboard must not cover text or confirmation controls. Existing captions remain editable after layout switches and reload. |
| P2 | Brush and color detail | Keep size/opacity and active color visible; expose advanced options in a temporary surface with a labeled alternative to repeat-tap gestures. Test whether tapping the canvas to dismiss a surface also paints; make the behavior explicit. |
| P3 | Preview consistency | Image replacement, materials and effects share a recognizable preview state, Apply/Cancel, and one undoable commit. Test live blend previews separately before adopting them; they must not flood history. |

Do not build a 22-button strip merely to match a workspace table. Audit the actions a student needs
in one drawing session. Keep layered export available through Inkflo's existing Export center;
there is no reason to copy CSP's Simple Mode export limitation.

## The next runtime study

**Partly answered:** layout hierarchy, feature discoverability and current version changes have
documentary evidence. Windows preferences and package identity have local observed evidence.

**Still unresolved:** real iPad/Android geometry, palm rejection, pressure, pen/finger arbitration,
repeat-tap timing, keyboard occlusion, handed reach, mode continuity and performance.

On a tablet with an explicitly recorded CSP build, use a disposable drawing: sketch → ink →
color → select/transform → add text → replace/import artwork → export. For each step record the
screen, input type, taps, visible feedback, cancellation and undo. Repeat portrait/landscape and
both handed layouts. Log whether the first canvas tap dismisses a surface, paints, or does both.
Compare the same task in Inkflo at the same viewport before deciding on implementation.

A mouse-driven Windows session or browser touch emulation cannot resolve the physical-device
questions. No CSP package data, icons, fonts, art or implementation code should enter Inkflo.
