# Affinity publishing workflows for Inkflo

## Start with a preflight warning that opens the item

Inkflo already groups print warnings by page in **Export → Print it**. **Review page** opens the Print desk, where the warnings are text entries. The missing step is getting from an individual warning to the problem artwork or lettering.

**Verified with Inkflo's current code.** A 20-line type frame in a one-inch-high box reports overflow through the existing typesetting function. Adding that frame left the print checklist identical. A 300-pixel image placed at four inches reported 75 dpi, and its warning contained only a level and message. The existing typesetting and lettering suites passed all 29 tests. The fixture used deterministic text measurement to exercise the project logic.

**Observed in Affinity 3.3.3.5004.** REA read the installed Windows managed assembly. The Preflight panel's profile-edit handler calls the profile manager. Resource Manager column clicks call its sort operation, and a resource row double-click calls its Locate Selection operation. The managed assembly also contains Master Pages, Book Page Number Options, Text Styles, and Data Merge panels or dialogs. The observed metadata and call sites establish the shipped UI surfaces. The Affinity interactions below are documented behavior, with runtime behavior outside this pass.

**Documented by Affinity.** Preflight can run live or on demand. Profiles control issue severity and thresholds. The panel can report overflowing text frames, low placed-image DPI, missing resources, and author-added reminders attached to objects. [Affinity Preflight](https://www.affinity.studio/help/sharing-preflight/)

**Inkflo proposal.** Give warnings a stable issue code, page ID, and optional target such as an image layer or a type frame. Start with placed-image DPI, overflowing type frames, and balloons outside the safe area. Selecting a warning should open the corresponding desk and select or highlight the object. Use the existing Export review and Print desk, and share the text measurement used for editing and rendering. Keep book-level items such as binding and page count in their current summary.

### Acceptance test

1. Add an overflowing type frame on page 2 and place a 300-pixel image at four inches on page 3 of a 300-dpi book. Give two placed images the same name to test selection by ID.
2. Open **Export → Print it**. Both warnings show the correct page. Selecting each opens the correct desk and selects the exact image or text frame. Keyboard navigation can activate the same actions.
3. Resize the frame and replace or resize the image. The resolved warnings disappear. Undo restores each warning to its original target. A removed object drops out of the report on refresh.
4. Keep the existing page-level warning summary and export available. Reuse the actual text layout and loaded font metrics so the warnings match the rendered page.

## What else carries over

| Priority | Affinity reference | Inkflo opportunity |
| --- | --- | --- |
| 2 | **Master pages and page numbering.** Shared elements update pages that use the master. | **Running footers for zines and anthologies.** Start with a reusable footer per book, rendered page number, optional left/right placement, and a per-page hide control for covers and splash pages. Renumber when pages move. Inkflo's current Page Templates copy panel layouts, and its page numbering already derives from book order. [Master pages](https://www.affinity.studio/help/pages-master-pages/) |
| 3 | **Resource Manager.** A placed object can be located through a resource entry, and changed linked files can be refreshed. | **Asset usage and updates.** Add a book-wide usage list, effective DPI per placement, and an explicit update to selected uses. Inkflo's image placement copies asset pixels into individual layer planes today. A durable asset ID distinct from the content hash could connect future placements while keeping stored copies exportable offline. Existing images can remain individually editable, and an instance can opt out of linked updates. [Placing content](https://www.affinity.studio/help/media-place-images/) |
| 4 | **Appearance and path text.** Affinity stacks editable strokes and can run type along a curve. | **Double outlines for sound effects.** Add two ordered strokes around editable lettering, with widths stored in the same units as existing outlines. This builds on Inkflo's one-outline caption style. Curved lettering can follow as a separate pass with its own spacing, orientation, and export tests. [Appearance](https://www.affinity.studio/help/panels-appearance-panel/) · [Text on a path](https://www.affinity.studio/help/text-path-text/) |

For an anthology or class mini-festival, two smaller follow-ups could use the same foundation. **Critique reminders** could attach to a panel, balloon, or image and appear with preflight issues until resolved. **CSV data merge** is already available in Affinity and can generate repeated contributor cards or table signs. If the workflow repeats, Inkflo could add limited contributor fields to its existing publication tools. [Affinity Preflight](https://www.affinity.studio/help/sharing-preflight/) · [Affinity feature overview](https://www.affinity.studio/get-affinity)

For press work that needs a supplied ICC profile or an explicit spot-color workflow, Affinity already exposes these export controls. Inkflo's print PDF uses rendered page images, so a workflow needing editable type or genuine spot colors needs to preserve the original assets and treatments before final output. [Inkflo print export](../../src/io/printexport.ts) · [Affinity export settings](https://www.affinity.studio/help/sharing-export-settings/)

## Scope and evidence

Replace Image was already merged in PR #14 when this pass began. The earlier [interoperability study](affinity-integration.md) records the PSD round trip and file-based exchange ideas. This pass adds the publishing study and evidence. The PSD drawing-template group-mask behavior and a native Affinity preflight interaction were outside the verified fixture.

The local evidence bundle identifies the Affinity 3.3.3.5004 assembly and the six inspected types. Inkflo source entry points include [print checks](../../src/geom/preflight.ts), [print review](../../src/ui/exportdialog.ts), [type layout](../../src/render/typeset.ts), [page templates](../../src/geom/pagetemplates.ts), and [image placement](../../src/ui/imageplacement.ts).
