# Book informed Inkflo feature proposals

2026-11-29. Source audit at `21d4437`. Research and implementation proposals; no application changes.

The strongest additions are a value-review preview, document-owned perspective setups, perspective measuring tools, and a reader rehearsal that exposes lettering flow and page-turn timing. Inkflo already implements many of the basic tools these books suggest. Build on those tools rather than adding another craft sidebar full of labels.

## Sources and coverage

The recursive PDF/EPUB search under `E:\2026\Dev\Apps\inkflo` found exactly these three files. No Making Comics EPUB was present in that search; the older research folder refers to a previous extraction of it. That older extraction is not a newly supplied source for this investigation.

| Source in the project root | Verified format and coverage | Useful evidence |
|---|---|---|
| `Framed Ink - Drawing & Composition for Visual Storytellers (Marcos Mateu-Mestre).epub` | 119,534 bytes; 127 resolvable spine entries including navigation/notice, 139,907 extracted characters, zero image assets. One spine reference, `cover`, has no manifest entry. OCR is visibly noisy. | Selected body sections on composition, continuity, staging and lettering. The absent illustrations cannot be evaluated. |
| `Perspective For Comic Book Artists_text.pdf` — David Chelsea | 178 PDF pages, 115,430 extracted characters; OCR contains errors. | Contents and selected chapter passages; visual inspection of PDF pages 83, 110, 127, 153, 154 and 163. |
| `will-eisner-theory-of-comics-sequential-art.pdf` — Will Eisner, Comics & Sequential Art | 166 PDF pages, zero extracted text characters; image-only scan. | Visual review of opening/contents pages and PDF pages 27–32, 40–45, 102–105 and 124–125. This is a focused chapter sample, not a complete reading. |

PDF locators below are **one-based PDF page positions**, not printed page numbers. EPUB locators are exact archive member names; their numbers must not be assumed to match a different edition.

Local extraction JSON, source SHA-256 hashes and study renders are in `.rea-work/books-2026-11-29/`, already excluded by `.gitignore`. The report contains original paraphrases and feature designs. Book passages, illustrations and traced examples are not app assets.

## Where REA helps

No REA session was opened. PDF extraction/rendering and EPUB package parsing answer the book questions directly. Ordinary source inspection answers what Inkflo implements. REA becomes useful for a later, explicit question about how a shipped drawing application implements a ruler, reference workflow or preview. It cannot fill in missing illustrations or establish that a proposed feature is artistically correct.

## What the current source already provides

These are static code findings, not claims of a fresh device or browser test.

| Capability | Owning source | Consequence for this plan |
|---|---|---|
| Centre/diagonal, rabatment, thirds and golden-section guides; grid and knife snapping | `src/geom/composition.ts:5`, `:77`; `src/ui/desks/layout.ts:518` | More generic composition grids have little value. Add ways to review the artwork. |
| One/two-point perspective controls, movable off-page VPs, horizon display; straight, parallel and radial assist | `src/draw/assist.ts:10–43`; `src/ui/desks/draw.ts:1354–1423` | Basic perspective assist is already built. |
| Ruler preferences stored on the device | `src/ui/desks/draw.ts:87`, `:102`, `:121` | No ruler/VP fields were found in the document model/schema. A book currently does not carry a named perspective setup. |
| Optional panel intent, transitions, rhythm strip and page-turn marker | `src/ui/panelcraft.ts:10`; `src/geom/rhythm.ts:29`; `src/ui/desks/layout.ts:475–492` | Extend the existing craft model; do not introduce a second transition taxonomy. |
| Setup/reveal checks, spread-side advice and downbeat/crossing controls | `src/geom/composition.ts:151`; `src/ui/desks/layout.ts:534–553` | Reveal rehearsal should extend these checks rather than recreate them. |
| Spread/scroll preview and actual page thumbnails | `src/ui/spread.ts:10–36`; `src/ui/bookview.ts:30` | Existing rendering surfaces can host the review modes. |
| Script/balloon synchronization, speech variants, reading-order warnings, output readability checks | `src/geom/lettering.ts:30`, `:219`, `:232`, `:409`; `src/geom/preflight.ts:39–62` | Add visible rehearsal and optional speaker anchors, not another word-count warning. |
| Motion Rhythm template consumes transition annotations | `src/io/motionplan.ts:39`, `:83–90` | Reuse this motion plan when previewing pacing. It is not a simulation of human reading speed. |

The existing [craft feature menu](craft-features.md) already proposes silhouette, focal-point, continuity and study features. This report refines their scope against actual source rather than treating them as new discoveries. In particular, transition-driven motion seeding is now implemented despite its older placement in a future wave.

## Features from Framed Ink

### 1. Value and squint review

**Evidence:** `EPUB/page_34.html` describes planning a composition through light/dark masses and lines of tension before detail; `page_37.html` discusses contrast and emphasis; `page_42.html` treats negative space as part of the message; `page_75.html` connects visual contrast with narrative contrast.

**Artist workflow:** Open the current page or spread in Review. Toggle grayscale, two values, three values, blur/squint, or a tiny thumbnail. Adjust thresholds and view original/review side by side. At Book level, see the same treatment across the chapter to compare emphasis and quiet passages.

**Implementation direction:** Render a small offscreen preview through the existing page renderer, then transform that preview. Cache by document revision, output size and review settings. Keep these settings in device preferences; no artwork mutation, undo entry or print/export effect. Start with grayscale and adjustable threshold before adding the rest.

**Acceptance:** The original page, saved book and ordinary exports are unchanged; text and paper remain legible in the original view; a long book does not allocate full-resolution previews for every page. Review continues to work with visible image layers and blended art.

**Important distinction:** Posterizing a flattened image is a value study, not a true character silhouette. Filling all nontransparent pixels black can turn paper/background art into a solid rectangle. A later silhouette mode should use an explicitly selected layer/group or artist mask, preserve transparency and show when the selection contains opaque paper. Do not promise automatic character recognition.

**Priority:** First. Preview-only changes offer useful feedback without adding document metadata. Effort estimate: small for one-page grayscale/threshold; medium for the complete page/spread/book set.

### 2. Focal entry and exit markers

**Evidence:** `EPUB/page_55.html` discusses carrying attention between successive shots; `page_27.html` discusses gaze and screen direction; `page_90.html` explains maintaining scene geography.

**Artist workflow:** Optionally tap where the reader should first look and where attention should leave each panel. Compare the marks between adjacent panels, or step through normalized panel previews. Allow a note explaining an intentional jump.

**Implementation direction:** Optional panel-associated annotations with normalized coordinates, bound through Inkflo's existing stable document ownership pattern. Keep the overlay separate from art. Compare alongside the actual page layout: a film cut and moving between comic panels are different reading experiences.

**Acceptance:** Marks follow the intended panel after supported layout edits, can be undone, and survive reload. A distant pair of marks is shown for comparison, never declared an error.

**Avoid:** The older proposal to infer focal quality from a luminance centroid or distance from thirds. A bright balloon can dominate that calculation without being the story's subject. Begin with artist-declared intent.

**Priority:** After value review. Medium effort, dependent on durable annotation ownership.

### 3. Scene continuity notes

**Evidence:** `EPUB/page_90.html` explains keeping the relation between characters, camera and background understandable; `page_104.html` connects body pose to camera, lighting and setting.

**Artist workflow:** For an optional scene, record actor A/B positions, travel direction and a simple axis. On the contact sheet show these notes next to shot thumbnails. Mark a deliberate axis crossing or re-establishing view.

**Implementation direction:** Start with manual notes and left/right arrows. A spatial scene diagram is a later feature, not a prerequisite. Tie subjects to identities if continuity advice is added; two unrelated characters facing different directions is not an axis violation.

**Acceptance:** No note is required, missing metadata produces no warning, and intentional discontinuity remains allowed. A screen-direction tag alone never claims to prove a 180-degree rule violation.

**Priority:** Later. Medium for notes; larger for a scene diagram and reliable cross-panel relationships.

## Features from Perspective for Comic Book Artists

### 4. Save perspective setups with the book

**Evidence:** Chapter introductions at PDF pages 72, 92 and 110 establish one/two/three-point construction; PDF page 161 discusses reducing setup labor. These support reusable construction aids; the named-preset interface is our product proposal.

**Artist workflow:** Name a setup such as “hallway, eye level” or “street, low camera”; save it to the book; apply a copy to another panel and adjust it. Keep tool strength and display density as personal preferences.

**Implementation direction:** Save artist-owned VP/horizon geometry in optional document fields, with explicit page or panel coordinates. Separate the reusable preset from each applied copy so editing one panel does not silently move another. Use Studio commands, schema validation and existing file export/import. Preserve off-page points and permit finite coordinates outside the page.

**Acceptance:** Old books load identically; a setup survives export/import and another browser profile; applying it is one undo step; moving or resizing a panel has documented coordinate behavior. Derive rays and grids at render time.

**Priority:** Second overall. Medium effort because persistence and coordinate semantics matter more than the menu.

### 5. Perspective measuring and equal divisions

**Evidence:** PDF page 72 introduces square divisions and a diagonal VP; PDF page 83 demonstrates measurement using a station point and picture plane; PDF page 163 illustrates a construction shortcut using scaled reference lines.

**Artist workflow:** Establish a ground plane and reference length. Divide a receding plane into equal real-world intervals for windows, paving or fence posts. Offer simple geometric construction with visible handles before adding dimension labels.

**Implementation direction:** Pure projective helpers for a valid plane and repeated intervals; derive the grid from the chosen plane. Equal screen-space distances are not equal perspective distances. Keep calibrated measurement distinct from a loose converging guide.

**Acceptance:** Independently checked front-facing and receding fixtures; predictable behavior near the horizon; a usable message for degenerate/parallel input rather than infinities. Generated guide lines are not persisted as artwork.

**Priority:** After saved setups. Medium to large depending on calibration UI; do not estimate this as a slider change.

### 6. Three-point perspective controls

**Evidence:** PDF page 110 introduces three-point views and the practical problem of very distant VPs.

**Artist workflow:** Enable a third convergence point for looking up or down; move it beyond the canvas through an overview or numeric controls. Keep a simple switch back to ordinary verticals.

**Implementation direction:** The assist engine already maps every entry of `Ruler.vps` to a candidate direction. The visible UI offers one/two-point setups. Extend UI, persistence and guides together; disable the extra fixed-vertical candidate when the third VP represents that axis. Merely appending another point does not validate a coherent camera construction.

**Acceptance:** All three line families snap correctly; off-page controls remain reachable; old one/two-point setups retain their behavior; extreme coordinates do not produce unstable strokes.

**Priority:** After persistence. Medium; calibrated camera construction can remain a later scope.

### 7. Perspective circles and figure scale guides

**Evidence:** PDF page 127 discusses circles inscribed in perspective squares and off-axis distortion; PDF pages 153–154 visually demonstrate eye-level relationships and the limits of fitting the figure into a box.

**Artist workflow:** Project a circle on a selected plane; optionally transfer a reference person's height to another position on the same ground plane. Use neutral scale sticks or an artist's own reference, not copied poses.

**Implementation direction:** Project a source-plane circle through a homography; do not treat an arbitrary oval inside a quadrilateral as a correct construction. Height transfer requires declared ground and reference height, not image guessing.

**Acceptance:** Projected circle lies in its projected plane, behaves at oblique angles, and agrees with independent geometry fixtures. Height guides explicitly assume a shared ground plane and preserve the artist's ability to exaggerate proportions.

**Priority:** Later, after calibrated planes/measuring. Large for both together.

## Features from Comics and Sequential Art

### 8. Reading path and lettering rehearsal

**Evidence:** PDF pages 28–30 visually discuss speech arrangement and time; pages 42–43 discuss reader control and the page's reading track. Framed Ink `EPUB/page_116.html` independently supports planning lettering while blocking the page.

**Artist workflow:** Toggle numbered panel/balloon connections on the actual page; step through dialogue in script order; optionally dim art or lettering to compare how each contributes. Show where expected dialogue and geometric placement disagree.

**Implementation direction:** Extend `readingOrderIssues` and the existing preview. Audit right-to-left behavior explicitly: the inspected checker orders balloons by increasing x within a quantized row and does not accept a book reading-direction parameter. Treat this as a specific review item, not a claim that all RTL handling is broken. Begin with deterministic overlays and manual ordering, not eye tracking.

**Acceptance:** LTR and RTL fixtures, multiple balloons in one panel, omitted script lines, moved balloons and border-crossing lettering. Displayed paths represent the app's expected order, not measured human attention. No speaker inference from arbitrary artwork.

**Priority:** Third overall. Medium; speaker-anchor checking is a separate follow-up.

### 9. Reveal rehearsal and pacing comparisons

**Evidence:** Eisner PDF pages 27–32 distinguish depicted duration from how panels and speech convey timing; pages 42–43 describe the reader's freedom to look around a page. Framed Ink `EPUB/page_75.html` discusses contrast and buildup.

**Artist workflow:** Switch between normal spread reading, single-page turns and a phone viewport. In page-turn mode hide material until the turn; in panel rehearsal expose the next panel only on request. Compare two artist-created rough versions side by side.

**Implementation direction:** Extend `spread.ts` and the existing reveal checks. Show that a surprise on the same visible spread is already exposed. Use manual stepping by default; optional playback can reuse the motion plan. Do not infer a universal reading duration from panel area or word count.

**Acceptance:** Correct covers, odd/even spreads, RTL page placement and phone clipping. Clearly distinguish ordinary print visibility from deliberate panel-by-panel concealment, since the latter changes the reading experience. Do not silently change exports or duplicate the entire book to compare two roughs.

**Priority:** Alongside reading-path rehearsal. Medium for preview modes; a persistent variant system is a separate larger change.

### 10. Acting and silent-read studies

**Evidence:** Eisner PDF pages 102–105 visually examine gesture/posture and selected moments; pages 124–125 examine the relationship between writing, images and pauses. Framed Ink `EPUB/page_104.html` supports pose readability within a composition.

**Artist workflow:** Temporarily hide dialogue in the review preview and judge whether the intended action or emotional change is understandable. Optionally write a one-line acting note and compare two original rough poses.

**Implementation direction:** A preview-only lettering toggle can be small if the renderer exposes the required controls. Acting notes should extend existing panel intent rather than create a compulsory character questionnaire. An original pose-reference library is independent content work.

**Acceptance:** Toggling the study view changes neither layer visibility nor saved/exported lettering; all notes remain optional. No automatic emotion classifier and no copied gesture dictionary.

**Priority:** Small follow-up to review, before a larger pose system.

## Proposed delivery order

1. **Review preview:** grayscale and adjustable two-value mode for one page, then blur/three values, spreads, chapter contact sheet and dialogue toggle. Verify with the current renderer, image layers, blend modes and a large book.
2. **Portable perspective:** document-owned named setups and per-panel copies, then third VP controls. Verify file round-trip, undo and coordinate transformations before adding generators.
3. **Reader rehearsal:** visible balloon/panel path, RTL audit, single-page/spread/phone reveal modes. Reuse existing lettering and reveal checks.
4. **Construction tools:** calibrated plane, equal divisions, then projected circles and height transfer. Validate geometry independently of the UI.
5. **Optional staging:** focal entry/exit markers, continuity notes and rough comparisons after real artist use establishes which annotations are worth maintaining.

These are scope estimates, not delivery commitments. The three leading choices solve different problems: value review helps image clarity; portable perspective reduces repeated setup; reader rehearsal helps sequence clarity.

## Decisions to retain

- Give the artist comparison views and construction aids. Do not score artistic quality, enforce thirds, label an intentional axis crossing wrong, or infer emotion from a silhouette.
- Keep review effects outside document mutations and ordinary export. Keep actual perspective geometry with the document and route edits through undo.
- Derive panels, grids, rays and preview images. Do not persist derived geometry to work around missing ownership decisions.
- The books establish principles; the workflows, implementation choices and effort estimates above are design proposals.
- Physical iPad/Pencil behavior, preview performance and new feature behavior are untested because this pass changed no application code. The Eisner coverage remains selective; Framed Ink's missing images remain unavailable.

## Investigation status

| Question | Result |
|---|---|
| Which PDF/EPUB books are present? | Answered by recursive filesystem inventory. |
| What usable evidence do they contain? | Answered for selected relevant passages/pages, with OCR and image limits above. |
| Which basic ideas already exist in Inkflo? | Answered by focused static source audit at the recorded commit. |
| Which features are worth developing? | Prioritized design proposals above. |
| Does a reference app implement them well? | Unexamined; requires a separately selected app/workflow, potentially REA. |
| Are these features built or validated on devices? | No implementation in this pass. |
