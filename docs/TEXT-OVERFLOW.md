# Text overflow checks

2026-12-03. Fixes the independent-frame failures reproduced by the linked-text REA study. This change does not introduce linked stories or automatic text resizing.

- A long unbreakable word that exceeds the available line width now sets `overset`, including when later lines fit. The original source stays editable and the renderer keeps its existing clipping behavior.
- A frame whose padded height cannot hold the first baseline returns no layout lines and reports overflow for nonempty text. Padding now applies vertically as well as horizontally.
- Drop caps use a complete grapheme, preserving surrogate pairs, combining accents and emoji sequences. An oversized drop cap also reports overflow.
- The text inspector updates its warning while typing; the existing red-plus overlay uses the same measured layout.
- Print checks produce `text-overflow` issues with page/frame IDs. Selecting one in Print or Export → Print it opens Caption, selects that exact frame and opens its inspector, including at phone width. Easy Print links to the detailed review.
- Frame measurements share the renderer's font and tracking logic. Bundled text fonts load before entering a desk, calculating the final export summary and rendering the existing page-export paths. Fonts arriving after a typeface change redraw the desk without rebuilding an actively edited text field.

`preflightPage` remains a pure checker with an optional injected text-layout callback. Browser UI callers use `ui/printchecks.ts`, which supplies the actual canvas font measurements. Existing non-browser callers can provide their own metrics.

Checks warn about clipping; they do not delete source text, automatically reduce font size or block an export. Independent text frames retain the current schema. The new Caption deep link carries page and frame IDs, rather than relying on duplicate visible text or frame names.

Validation: typecheck and production build; 679 unit tests passed, four skipped; three new browser tests cover exact selection, resize/undo, save/reload, Easy/Advanced review, phone inspector access and loaded-font rendering. Seven existing export/website browser checks also passed. The new rendered fixture compares PNG and PDF pixels with the PSD composite with zero channel differences above 3/255. Original text is unchanged.

Native Affinity/InDesign import, physical pen behavior, font equivalence across operating systems and exhaustive glyph-ink bounds are outside this validation. Width and height checks use the shared advance-width and baseline layout model; this is not a claim to detect every possible overhanging glyph. Existing build chunk-size warnings remain.
