# Drawing quality: reference workspace and lettering

2026-12-01. Research only. This pass checks current Inkflo source and existing tests, reads primary
vendor documentation, and runs a controlled browser probe of Inkflo's text layout. It does not
claim a new native CSP/Procreate runtime comparison or physical tablet test. Companion:
[tablet UX study](csp-tablet-ux.md).

## Reference images: what exists and what remains

**Source observed:** Inkflo already imports artwork as a reference layer. Reference layers default
to `prints: false` (`src/doc/model.ts:429`); the shared renderer excludes nonprinting layers when
`printOnly` is requested (`src/render/page.ts:254`). Place Image exposes the role explicitly
(`src/ui/imageplacement.ts:194`), and image bins offer Place as reference (`src/ui/assetbins.ts:77`).
They use the page's placement, panel clipping, rotation and layer storage, rather than a separate
view of the source image. Existing Replace Image is useful for revising placed references too.

**Source observed:** `colourAt` renders a one-pixel sample of the page at a scale capped at 150 dpi,
with current panels, pencil visibility and balloon exclusion (`src/ui/desks/draw.ts:609`). That is
page-composite sampling, including reference layers visible in the page; it is not raw source-image
sampling. An antialiased edge can therefore differ from its source pixel. This is a distinction
to explain, not automatically a bug.

**Bounded gap:** a search of `src/ui`, `src/render`, `src/doc` and the browser tests found placed
references and asset bins, but no independent image-reference window with its own pan/zoom/rotate
and sampling state. The `subview` function in `layerspanel.ts` changes layer-menu presentation;
it is not an image reference companion. This search does not establish absence of unrelated
external reference workflows.

**Documented comparisons:** CSP Sub View independently navigates images, supports multiple
references, and samples colors inside the reference palette. Procreate's Reference Companion
can show an imported image or a live canvas preview in a movable, resizable surface. These
documents establish affordances, not touch performance or exact sample/color-management behavior.
[CSP Sub View](https://tips.clip-studio.com/en-us/articles/683)
· [Procreate Reference Companion](https://help.procreate.com/articles/ZWopfZ-reference)

**Inkflo design choice:** keep two distinct purposes discoverable:

- Place as reference: a nonprinting image positioned with the page, useful for tracing/alignment.
- Open as reference: an independent source view, useful for looking and color picking while drawing.

An initial companion should reuse image decoding, asset storage and resident image limits. It
does not need to copy CSP palettes or provide a second drawing canvas. Source view pan/zoom/rotation
and surface placement are device/view preferences; adding/removing a book asset remains a document
operation. Whether a reference choice persists per book or per device is an explicit product
decision, not something established by either vendor's screenshots.

### Reference acceptance fixture

Use a student-owned transparent PNG with solid red/green/blue squares, a partially transparent
edge, and a readable fine-grid region; also use an oversized image and an unreadable PNG.

| Action | Required result — Inkflo choice |
| --- | --- |
| Open independently while a drawing layer and brush are active | Active drawing layer, tool, selection, zoom, rotation and undo position do not change. No page layer is created. |
| Pan, zoom, rotate or fit the reference | Only reference view state changes. Drawing coordinates and physical page size stay unchanged. Labels distinguish reference rotation from page rotation. |
| Sample a solid square | The selected drawing color changes without adding a content undo step. Source image pixels remain unchanged. A visible mode/button is available alongside a gesture. |
| Sample alpha/edge regions | Define whether sampling returns source RGB, premultiplied/composited color, or no color for full transparency. Show a checkerboard; never silently sample the application's background as though it were painted content. |
| Switch reference images | Preserve the current stroke's tool settings and canvas selection. Decide and test whether each image remembers its own view. |
| Dismiss, reopen, change handedness or orientation | Surface stays recoverable and controls stay reachable at 1024×768 and 768×1024. No first-tap-through paint mark on dismissal. |
| Cancel picker or choose unreadable image | Current reference and current artwork stay intact. Oversized images use the existing explicit reduction choice. |
| Export/save/reload | Independent view does not leak into printed/exported page pixels. Book assets remain available by the declared persistence policy; view actions do not flood book history. |

**Unresolved:** real stylus/finger arbitration, hand occlusion, source vs display color management,
browser image-decoding differences and memory pressure with several large references. A native
app reference screenshot cannot establish browser memory or latency behavior.

## Lettering: current capabilities

There are two existing tools, both of which should remain understandable:

| Current feature | Source evidence |
| --- | --- |
| Editable balloon wording, speaker/panel links, continuation groups and script synchronization | `src/ui/desks/caption.ts:105`, `:895`, `:915`; `src/geom/lettering.ts` |
| Balloon body movement with tails staying toward speakers; separate tail tips/curves | `src/ui/desks/caption.ts:611`, `:624`, `:629` |
| Balloon resize changes body minimum size; SFX resize changes text scale | `src/ui/desks/caption.ts:637` |
| Fit balloon to text, style/font/size/color, readability checks and fixes | `src/ui/desks/caption.ts:892`, `:977`, `:1099` |
| Separate Type frames: words, fonts, size, leading/tracking, alignment, columns, padding, drop caps and frame geometry | `src/ui/typetool.ts:100`, `:118`, `:133`, `:146` |
| Type frame move/rotate/resize; two-finger transform; cancellation of active pointer drag | `src/ui/typetool.ts:158`, `:185`, `:205`, `:232` |
| Text changes preview on input and become an edit on change; controls coalesce their live updates | `src/ui/typetool.ts:55`, `:100`; balloon words use focus/input/change at `caption.ts:895` |
| Shared canvas text renderer clips to frame bounds and reports layout overset | `src/render/typeset.ts:148`; `src/ui/typetool.ts:115` |

The Type frame stores a plain string plus whole-frame formatting (`src/doc/model.ts:542`;
`src/doc/schema.ts:426`). It does not encode styled character ranges, per-pair kerning or a rich
text document. This is a scope boundary, not proof that all of those features are needed now.
The current font-style buttons do not check per-font bold/italic availability; actual synthesized
font appearance varies by browser/font.

**Documented comparison:** CSP explicitly distinguishes balloon resize from font-size change;
resizing the body rearranges text without changing its point size. It also provides separate
tail and outline control points. Inkflo should preserve that useful distinction rather than
turn every body drag into font scaling. [CSP balloons](https://help.clip-studio.com/en-us/manual_en/540_comic/Balloons.htm)

Procreate documents live typeface previews, character-selection-based formatting, and separate
style controls. These are useful discoverability references. They do not make whole-frame
formatting equivalent to rich text. [Procreate Edit Style](https://help.procreate.com/procreate/handbook/text/text-edit)

### Controlled findings: layout correctness needs work before richer controls

**Measured browser probe:** a temporary headless Chromium page imported the current
`/src/render/typeset.ts` through Vite, called `layoutType`, and used a deterministic measurement
function `text.length * size * 0.5`. No application files were edited. At scale 72, width 1 inch,
height 1 inch and size 12:

| Input | Observed result |
| --- | --- |
| `Supercalifragilisticexpialidocious` | Right edge 204 px in a 72 px frame, but `overset: false` |
| Unspaced `你好世界你好世界你好世界你好世界你好世界` | One line, `overset: false`, despite exceeding width |
| `😀 hello` with a two-line drop cap | Drop cap became lone high surrogate `\ud83d`; remainder began with `\ude00` |

These are algorithmic observations with deterministic metrics, not a visual CSP comparison.
The renderer clips at the frame boundary (`typeset.ts:158`), so undetected horizontal overflow
can hide content without triggering the overset warning. The causes are bounded and traceable:
whitespace-only tokenization at `typeset.ts:76`; an oversized first token is still accepted at
`:99`–`:103`; drop-cap extraction uses a UTF-16 code unit at `:83` and `slice(1)` at `:88`.

**Proposed correction contract:** choose an explicit long-token policy (break safely at grapheme
boundaries, allow overflow with an accurate warning, or both as a user setting). Preserve Unicode
graphemes in drop caps. Include combining marks, emoji variation selectors/ZWJ sequences, long
URLs, and CJK without spaces in the fixtures. A full multilingual shaping/line-breaking engine
is a larger question; do not claim it from changing `split()` alone.

### Lettering acceptance fixture

Create a page with one speech balloon, a curved tail, two continuation balloons, one SFX, and a
Type frame containing several paragraphs. Add short dialogue, a long word, CJK, accented combining
marks, emoji, manual breaks and empty lines. Keep a normal image/drawing layer underneath.

| Action | Required result — Inkflo choice |
| --- | --- |
| Edit wording, finish entry, then undo/redo | Text and script linkage restore together at the declared transaction boundary. Native textarea undo must not accidentally undo a page edit while typing. |
| Resize a speech body | Point size stays stable; line wrapping/body bounds update predictably. Tail tip remains directed toward the speaker. Undo restores body and tail together. |
| Resize SFX or change font size | Deliberately changes glyph size; UI wording distinguishes this from text-frame reflow. |
| Resize Type frame | Reflows text without silently changing point size. Any clipped text is accurately reported, including horizontal overflow. |
| Start pointer transform, then pointercancel/Escape | Restore original object geometry with no partial edit. Test balloon body, tail, Type frame, and two-finger transitions separately. |
| Switch Studio/Focus, theme, orientation or selected object while typing | No lost text, duplicate commits, unexpected font reset or stale selection. Define when input is committed before rebuilding or leaving a desk. |
| Open the on-screen keyboard | Selected text/frame, caret and completion controls remain reachable. Test full, floating and split keyboards where supported. Closing keyboard must not dismiss the selected lettering object. |
| Input with an IME or dictation | Composition candidates are not prematurely committed/cancelled by app shortcuts. Arrow keys in the text field move the caret rather than the frame. |
| Export/save/reload | Wording, Unicode, font identity/fallback, bounds and tails survive. Compare screen, PNG and PDF at equal physical size, including warning state and font loading. |

**Source-bounded unknown:** searching `src` and `index.html` found no explicit VisualViewport,
VirtualKeyboard, keyboard-inset or `interactive-widget` handling. Browser viewport resizing may
still provide useful behavior; this search does not prove an occlusion defect. Test on device
before selecting a keyboard avoidance implementation. Existing keyboard routing correctly leaves
undo and arrow handling to editable controls (`src/ui/desk.ts:1138`; `caption.ts:845`).

## Checks completed in this pass

- `npm exec vitest run src/render/typeset.test.ts src/render/caption.test.ts src/geom/lettering.test.ts src/geom/tailbend.test.ts`:
  **35 tests passed across four files**.
- `node --test e2e/caption.e2e.mjs`: **two cases passed** (Type frame transform/nudge and balloon
  nudge). These are mouse/keyboard browser tests, not a native tablet keyboard or stylus test.
- The controlled layout probe above reproduces correctness gaps not covered by those passing
  tests. No product change or claim of full lettering quality parity was made.
- A separate controlled interop probe found that Type frame text appears in the PSD composite
  but is omitted from layered PSD child artwork. Reimporting the supported children therefore
  loses that lettering. See [the interop study](drawing-quality-interop.md) for its fixture,
  measured result and owning export source. This is a fidelity issue to fix before promising
  a safe drawing-app round trip; it is distinct from reference-window presentation.

## Suggested sequence

1. Correct silent horizontal overflow and Unicode drop-cap splitting; add behavior-focused tests
   for those reproduced cases.
2. Verify text transaction boundaries and save/undo/reload under layout changes and input focus.
   Include the Type-frame PSD round-trip defect from the interop report in this correctness pass.
3. Test a real tablet's keyboard/caret/handle interactions before rearranging the Caption UI.
4. Add a minimal independent reference source view, reusing image/storage code; test color/alpha
   semantics explicitly.
5. Revisit selected-range formatting and extra typography only if student workflows require it.

Do not treat a new reference window or more text controls as proof of professional drawing quality.
The immediate quality wins here are honest overflow, intact Unicode, predictable text transactions,
and references that do not interfere with drawing.
