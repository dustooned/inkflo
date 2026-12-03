# Inkflo linked text and overflow contract

2026-12-03. This is a proposed behavior contract, based on [Affinity evidence](affinity-linked-text-evidence.md) and the [controlled Inkflo baseline](inkflo-text-overflow-baseline.md). No linked-text schema, UI or fixes are implemented by this study.

## First implementation priority: honest overflow

Before introducing chains, fix the two confirmed false-negative fit cases: an unbreakable word wider than the frame, and a positive-height frame that cannot show the first baseline. Preserve the full source string. A clipped result must not be labeled as fitting. Correct the grapheme handling of drop caps as part of the same layout boundary work.

Show a readable frame-local message and a book-wide issue that can select the actual frame. Keep ordinary fitting and vertical-overset behavior working. Preflight must consume the same measured layout used for drawing, with loaded fonts, tracking, columns, padding and paragraph settings. Do not add a separate estimate that disagrees with the renderer.

## Story versus frame

A story owns one exact editable source string. Frames own geometry and an explicit place in a story sequence. Frame contents displayed on screen are derived ranges of that source, not separately persisted copies of visible words.

Proposed first-release structure, not existing schema:

- Book-local story ID, exact text and a uniform story text style.
- Ordered frame references by page ID and frame ID. One canonical ordered list; avoid storing a list plus independently editable previous/next links.
- Frames retain their geometry, columns, insets, background and vertical alignment. Linking an empty target adopts the source story's typography with a clear preview. Rich styled ranges and independent per-frame text styles require later rules.
- Computed frame ranges, glyph/word positions, remaining source and issue state stay derived. The document persists source and geometry, not stale line breaks or source offsets tied to a font/layout version.

Existing independent `TextFrame.text` documents remain supported. Migrate only affected frames when a user explicitly links them. Balloon dialogue and script-to-balloon assignment remain separate from prose stories in the first version.

## Lossless layout interface

Extend layout to accept a story source range and return the exact consumed source interval, display runs, next offset, fit state and issues. Current normalized `SetWord` strings cannot be joined to recover the source.

Keep offsets in a defined unit (UTF-16 is a practical JavaScript choice), but only break source on safe grapheme boundaries. Surrogate pairs, combining marks and emoji ZWJ sequences must not split. Preserve original repeated spaces, tabs, CRLF, blank paragraphs and trailing newlines in source even when display rules normalize some spacing. Transformations such as capitalization do not change source ownership or offset mapping.

Define a whole-line progression policy and explicit width handling. A long URL or CJK run can wrap at allowed grapheme boundaries, or produce a width-overflow issue with its exact unplaced range; it cannot vanish or claim fit. Drop-cap content is consumed exactly once. A frame too small for any text reports zero progress. A chain visit limit plus strictly monotonic offsets prevents infinite reflow when empty or zero-capacity frames occur.

## Initial user flow

Select a text frame, choose **Continue text…**, then choose an empty frame on this page or another page from a labeled list/preview. Provide a keyboard-accessible action alongside any canvas connector. Display an explicit destination page and frame label; titles alone are not identities.

Before confirmation, show which frames will become connected, the typography adoption and whether any text remains unplaced. Cancel changes nothing. After linking, show the previous/next destination and an overflow message when needed. Connection indicators are editor guides, excluded from the shared page renderer's export content.

First release accepts an unlinked story source and empty unlinked targets. Reject self-links, repeated frame references, cycles, cross-book references, dangling/deleted targets and unsupported populated-target merges before changing the document. A later merge feature needs a separator/content preview and its own undo contract; do not guess whether a newline should be inserted.

## Operations and text-preservation rules

All rows below are Inkflo choices. Legacy Affinity unlink documentation informs the distinction but is not claimed as verified current runtime behavior.

| Action | Proposed result | History and warning behavior |
| --- | --- | --- |
| Link A to empty B | One story flows through A then B; source bytes unchanged | One undo restores both independent frames and original styles |
| Resize a frame | Same font size and source; recompute flow through later frames | One finished resize operation; no implicit font shrinking |
| Edit story text | Update one source and reflow the chain | Normal text-edit undo grouping; downstream slices are not separate edits |
| Insert empty frame B between A/C | Sequence becomes A/B/C; source unchanged | One undo restores A/C; ranges recompute |
| Delete middle frame B | Sequence becomes A/C; all source stays in the story | Warn if remaining capacity is insufficient; undo restores B and its position |
| Delete a page containing linked frames | Remove those frame references and reconnect surviving sequence | Source survives even if no capacity remains; one page-delete undo restores frame membership |
| Remove the last frame of a story | Retain the story as unplaced text until explicitly discarded or reassigned | Never silently delete the only copy of prose; surface recovery and undo |
| Disconnect following frames | Keep all source in the upstream story; downstream frames become empty independent frames/stories | Preview says following frames will be empty; upstream may become overset; one undo restores source and membership |
| Move/reorder pages | Preserve explicit frame sequence; do not silently sort it by new page position | Recompute page labels; warn separately if continuation now jumps backward in reader order |
| Reorder a story's frame sequence | Explicit operation separate from page move | Preview old/new destinations; one coherent undo |
| Cancel link or create operation | No document mutation | No undo step, orphan story or partial assets |

Text deletion is a separate user edit. Geometry deletion cannot double as implicit story deletion. Removing unused/orphan stories needs an explicit recoverable policy.

Do not silently enable duplication of a linked page until duplication ownership is specified. A duplicate must not unexpectedly join the original chain, share mutable source, or lose hidden overflow. Likewise, copying a story between books requires a fresh book-local identity and complete internal reference handling.

## Overflow and issue navigation

Distinguish capacity overflow (text remains after the last frame), width overflow (a run cannot fit horizontally), zero-capacity frames, invalid chain references and source/font failures. Editor visibility does not decide whether a problem exists: hiding overflow must not clear a warning.

Use stable issue data such as code, severity, story ID, page ID, frame ID and affected source range, plus a human-readable message. Locate navigates to and selects the frame; it never modifies text. Actions such as Increase frame size, Continue text, Edit text and Check again should be explicit, not an automatic shrink-to-fit command. A resolved issue clears after reflow; undo restores it. Duplicate frame names must still navigate correctly.

Preflight may show one story-level remaining-text issue with related frame context, rather than duplicating the same end overflow on every frame. Separate frame geometry problems still identify their own frames. Show an accessible status message and more than a red glyph alone.

For initial exports, warn consistently in Easy and Advanced when included story content will be clipped. Do not invent an export refusal without a defined product policy. Any override must preserve full text in `.inkflo` and label the flattened output honestly. A backup that preserves full source is different from a PDF/PNG/PSD whose visible image omits unplaced text.

## Persistence and export

All page renders—screen, thumbnail, print, scrolling images, PDF, PSD and website—must resolve story layout from the same book context. This crosses the current page-only `drawTypeFrames` boundary; changing only the text inspector is insufficient.

Story references and exact source must survive normal save/reopen, backup/import, undo/redo and independent starter creation. Portable backups cannot depend on font layout caches or another book. `.inkflo` retains editable source; the existing PDF/PSD outputs remain rasterized unless their separate export formats are extended.

Publishing-package `lettering.txt` needs a story-aware policy: include each story source once in story order with frame/page associations, not repeated once per frame. A page-range export can intentionally select only part of a chain; its summary should distinguish the full saved story from the visible selected-page output. Do not mark the omitted linked pages as missing source or duplicate all story text into every selected page.

## Acceptance matrix

| Fixture | Required observation |
| --- | --- |
| Three frames across two pages | Resize A and text moves through B/C; concatenated consumed intervals plus remainder equal the exact original source without gaps/overlap |
| Mixed columns, padding and paragraph spacing | One layout engine drives frame breaks and overflow; changing geometry/style reflows in order |
| Very short first/middle frame | Zero-progress frame is reported; chain terminates without hanging or losing the source |
| Long URL/CJK run | Wrap or explicit width issue; never false fit with clipped content |
| Emoji, combining accent, ZWJ at break/drop-cap boundary | Complete graphemes survive in source and display; no isolated surrogate is emitted |
| CRLF, double spaces, tabs, blank/trailing paragraphs | Exact source survives link, resize, undo and backup/import |
| Middle-frame or page deletion | Same story source; surviving links reconnect; capacity warnings update; undo fully restores the document |
| Disconnect populated chain | Upstream retains all source, downstream is empty as previewed, undo restores exact chain and text |
| Page reorder | Stable chain sequence and IDs; continuation labels reflect new page positions; export remains physical reader order |
| Invalid/self/cyclic/cross-book target | Validation rejects before mutation; source and history unchanged |
| Warning navigation with duplicate frame names | Correct page/frame selected, no content mutation; resize resolves and undo restores issue |
| Persistence and outputs | Reload and `.inkflo` round trip preserve source/links; rendered exports match shared layout; publishing text appears once |
| Phone and keyboard | Connect/cancel, next-frame navigation and overflow recovery remain reachable without tiny canvas-only targets |

These are future acceptance requirements, not tests already passed. The current baseline probe covers independent frames only.

## Implementation sequence

1. Repair fit detection and grapheme drop caps, then add measured, actionable overflow issues for independent frames.
2. Add exact consumed-source ranges and prove progression on whitespace/Unicode/zero-capacity fixtures.
3. Add book-local stories and explicit links to empty targets, with one undoable document operation per structural change.
4. Pass book context through all render/export paths and update publishing text extraction.
5. Add page/deletion/reorder/persistence tests before considering populated-story merges, auto-pagination, styled text runs or shared-master frames.

The first useful patch can ship independently at step 1. Linked chains should not be advertised until their source-preservation and output gates pass.
