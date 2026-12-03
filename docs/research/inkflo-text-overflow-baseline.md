# Inkflo text-flow baseline and overflow contract

Study date: 2026-12-03. Source: main `1281cf98116d933a1340d0046455102d731c8468`. This is a controlled Chromium probe of the current Inkflo functions plus bounded source inspection. It is not a native Affinity observation or a newly implemented linked-text system.

## What currently owns the text

`src/doc/model.ts` stores page-local `Page.texts?: TextFrame[]`. Each `TextFrame` has an ID, its own `text` string, page-inch position/dimensions, font/point size, leading, tracking, alignment, one-to-three-column settings, indentation, paragraph spacing, drop cap, capitalization, color, background, padding and optional rotation. The inspected definition does not contain a story ID, frame chain, previous/next frame link or continuation offset. `src/doc/schema.ts:textFrame` validates this frame data. This bounded schema/source inspection establishes the current document contract, not absence of every possible future or plugin mechanism.

`src/render/typeset.ts:layoutType(frame, scale, measure)` accepts one frame's full text and returns `lines`, `drop` and `overset`. It flows text between columns of that frame; it does not return a consumed character range or remainder. `drawTypeFrame` uses the same layout function with actual canvas text measurement, then clips drawing to the frame rectangle. `render/page.ts` calls `drawTypeFrames` for a page. Current drawing and serialization therefore already preserve the source string even where the displayed text is clipped.

The text tool's inspector warning and red-plus overlay are both conditional on `layoutType(...).overset` (`src/ui/typetool.ts`). The current preflight function does not inspect text frames. It reports balloon/script/image and print checks, and cannot currently identify an overflowing text frame for navigation.

## Reproduced cases

The local runnable probe loads actual `layoutType`, `drawTypeFrame` and `preflightPage` modules in Chromium 153.0.8010.12 on Windows. It uses both deterministic measurement (`UTF-16 length × point size × 0.6` at 72 px/in) and actual browser font measurement/rendering. The deterministic width illustrates geometry; it is not a native font metric or a claim that the actual word has exactly that width.

| Fixture | Actual result | Implication |
| --- | --- | --- |
| A short sentence, 3 × 1 in, 16 pt | One line, `overset=false`, visible pixels | Ordinary fitting baseline works in this fixture. |
| Repeated normal words, 1 × 0.3 in, 16 pt | One visible line, `overset=true` | Vertical overset is detected for this ordinary paragraph fixture. The rest remains in the original string. |
| One 136-character word, 1 × 1 in, 16 pt | One line, `overset=false`; the renderer clips it to the frame | Horizontal overflow can be silent. The deterministic line edge is 1305.6 px for a 72 px frame. The word is accepted into the empty line regardless of width. |
| `MMMM`, 1 × 0.03 in, 16 pt | One layout line, `overset=false`, **zero visible pixels** in the transparent render | Initial-baseline capacity needs validation before claiming the text fits. The current path places the first line before checking that it fits. |
| Nonempty text, zero-height frame | No lines, `overset=true`, zero visible pixels | The explicit invalid-height early return catches zero height, but does not cover the positive-height fixture above. |
| Double spaces, CRLF, blank paragraph, tab, trailing newline | Source unchanged; returned word sequence is normalized | Layout words do not preserve source spacing and paragraph delimiters and are not a safe continuation source. |
| `😀 hello`, three-line drop cap | Drop is isolated high surrogate 55357; remainder begins with low surrogate 56832 | Drop-cap extraction uses a UTF-16 code unit rather than a complete character/grapheme. |
| `e` + combining acute + `clair hello`, drop cap | Drop is `e`; remainder begins with combining acute 769 | Even code-point slicing alone would not preserve the grapheme. |

For every fixture, adding the text frame left `preflightPage` identical to the no-text baseline. The only warning in these empty-art pages was "No ink on this page yet." This includes the ordinary case where `overset=true`; the print check has no text-overflow integration today.

Source text was unchanged for all fixtures. These results show display/layout and warning defects, not destructive mutation of saved source text. Actual pixel counts are environment-specific; the zero-pixel short-frame result and observed flags are facts of the recorded browser fixture, not universal font coverage.

The schema requires positive frame dimensions. The zero-height fixture directly exercises the layout guard and is not a valid parsed document; it must not be reported as a normal saved-book case. The positive 0.03-inch fixture is accepted by that dimension rule, but this probe does not establish whether normal pointer resizing permits reaching that height.

Implementation priority: make standalone frame fit detection and preflight/navigation honest first, then add consumed-source ranges and linked chains. A chain built on the current false-negative fit checks could silently move or omit visible content while still claiming that all frames fit.

## What linked flow must add

These are proposed Inkflo acceptance requirements, not implemented behavior or observations about Affinity.

1. **Authoritative story source.** Keep original story text and semantic paragraph boundaries as stored content. Do not generate a remainder by joining rendered words. Decide how existing independent frame strings migrate before adding links.
2. **Lossless progress boundaries.** Layout must report source ranges consumed by each frame and a reason when text remains. Text transformations for capitalization and drop caps cannot destroy mapping back to the original source. Source offsets need a defined unit, grapheme-safe break rules and an explicit policy for whitespace/blank paragraphs at frame boundaries.
3. **No progress is safe.** A too-short, zero-height or width-constrained frame can consume zero source text. It must produce a visible warning and allow continuation to a later usable frame without looping, dropping text or claiming success. Chain traversal needs finite limits and cycle detection.
4. **Two-dimensional overflow.** Recognize both vertical capacity exhaustion and tokens wider than the available line. Choose and document a long-word/URL/CJK fallback: safe break, deliberate overflow warning or other explicit policy. Clipping alone cannot count as successful fitting.
5. **One measuring path.** Preview, selected-frame warning, chain overflow and export checks use compatible loaded fonts, tracking and frame geometry. A test-only width estimate cannot certify production fit. Font fallback and font changes should invalidate dependent layout.
6. **Explicit continuation order.** A story flows through a defined frame sequence, not an incidental DOM order. Page reorder/move must have a documented effect on that sequence. Frames keep stable identities when pages move; jumps/labels and preflight navigation use current page positions.
7. **Atomic edits.** Link, unlink, insert, remove and reorder operations preserve the complete original story. Linking populated frames requires a defined concatenation/delimiter rule; unlinking needs explicit source ownership and split semantics. Deleting a page/frame must not silently delete or duplicate story text. Each operation has coherent undo/redo and save/reopen behavior.
8. **Honest warnings.** Report the chain's remaining source text and distinguish an overflowing end frame from a frame merely linked to overflow. Preflight needs a stable issue code, story/frame/page IDs and a navigation target; clicking it should select the actual frame and reveal the overflow. Resizing or editing clears resolved warnings, and undo restores them.
9. **Portable and consistent output.** Backup/import retains exact story text, frame order and links; every page export derives from the same story layout. Reader-order page export must not duplicate or omit text. Rasterized PDF/PSD output still needs truthful editability labeling.

## Regression fixtures before implementation is accepted

- Three-frame chain: first frame on page 1, second and third on page 2. Resize the first to move text through all three, then undo, save/reopen and compare the original story byte-for-byte. Record every consumed range to detect gaps/overlap.
- Insert an empty frame and a zero-capacity frame in the middle. Confirm no text loss or infinite reflow; issue targeting identifies the problematic frame and remaining content correctly.
- Link two populated frames; undo. Unlink in the middle; undo. Delete the middle frame/page; undo. Source ownership and text boundaries must follow the declared policy on every step.
- Reorder pages without changing frame IDs. Verify the chosen flow order, continuation-page labels and exported reading sequence. Add a separate test for an explicit rethread operation if it is supported.
- Test a very long URL, CJK without spaces, a surrogate-pair emoji, combining accents and emoji ZWJ sequences at a frame boundary and in a drop cap. Exact source text survives; no lone surrogate is emitted into a layout run.
- Test CRLF, repeated spaces, tabs, blank paragraphs and trailing newlines across frame boundaries. Define what is rendered versus stored; never infer continuation from normalized words.
- Preflight an overset final frame, horizontal overflow and an under-height initial frame. Clicking each issue selects the exact frame despite duplicate frame titles; resolving it and undoing gives matching warnings.
- Run the same font/layout fixture through on-screen canvas, PNG, PDF and PSD exports, and compare appearance within documented raster tolerances. Font substitution and native editor imports remain separate interoperability tests.

## Evidence and limits

Local evidence: `.rea-work/text-flow-contract/inkflo/probe.mjs` and `results.json`. The result records fixture strings, dimensions, actual flags, output fields, visible-pixel counts, warning comparisons, source hashes and probe SHA-256. Run the probe from the main `export-release` worktree, whose installed dependencies and harness serve the main source, passing an absolute result path. It starts/stops an isolated local dev server and Chromium browser; it does not modify application source or user books.

The current probe does not exercise pointer interactions, actual linked frames (which the inspected schema does not define), native Affinity, platform-wide font equivalence, screen-reader announcements, all scripts or deletion/garbage-collection behavior. No fix is implemented by this report.
