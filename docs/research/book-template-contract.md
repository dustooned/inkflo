# Inkflo book-template contract

2026-12-03. Design proposal following [Krita template evidence](krita-template-contract.md) and [Affinity template evidence](affinity-template-contract.md). This pass ends at a behavior contract and starter specifications. No new template UI, template schema or starter books are implemented by these documents.

## Decision

A **book starter** is a complete, versioned starting book. Creating a book from it copies the pages, editable text, layouts, styles and required assets. Subsequent edits to the saved starter never change books already created from it.

A **page layout** is the existing lighter operation: cuts, panel style, grid and downbeat. It can reshape a page without replacing that page's writing or artwork.

A **shared book element** is a later, explicit feature for a repeated footer, title or border. Its definition belongs to the book; it is not a link back to a library starter. Ordinary copied layouts do not imply inheritance.

This separates three useful operations while keeping creation simple: choose a starter, see what it includes, supply a title and create a new book.

## What current Inkflo already establishes

- `geom/pagetemplates.ts` captures layout geometry, style, grid, size and downbeat. It does not capture text frames, artwork or a page sequence. `ui/pagetemplates.ts` exposes six standard grids and saves custom layouts in device-local storage.
- `Studio.importInkflo(bytes, true)` already imports a full bundled starter as a new book, resets book timestamps and opens it at Script. It carries referenced asset bytes through the normal book save path. This is the foundation to reuse, rather than inventing a second rendering or storage system.
- The controlled browser probe created three independent imports of The Last Train on main commit `1281cf9`. Changing a balloon in A, flushing and reopening preserved A's edit; B and a new C retained the original. Book IDs differed. Child page IDs were reused. The existing behavior therefore does not justify requiring globally fresh child IDs without examining their key scope.
- That probe covers text mutation, save and reopen. It does not certify artwork mutation, deletion/asset garbage collection or all internal references. Evidence and runnable probe are under `.rea-work/book-template-contract/`.

## Proposed contents

| Part | Contents | Ownership after creation |
| --- | --- | --- |
| Catalog metadata | Stable starter ID, schema/catalog version, name, description, preview, intended page count, format, reading direction and credits | Catalog metadata may be referenced for provenance only |
| Book settings | Trim, DPI, binding, bleed/safe settings, lettering styles, required brush snapshots | Independent values in the created book |
| Page sequence | Reader-order pages with titles, cuts, layout, guides, text frames, balloons and optional example script | Editable independent page state |
| Placements | Image bytes plus placement, crop and collage metadata; clearly marked replaceable examples | Independent mutable placements, portable asset bytes |
| History/navigation | No source undo/redo history, stale selection, pending import or dirty-save state | Fresh history and sensible first page/desk |
| Provenance | Starter ID/version, content credits and license requirements | Informational; never an automatic update link |

An image placeholder must be a real replaceable placement, not an empty ink layer masquerading as a frame. The existing Replace image flow is a candidate to reuse. Placeholder behavior must be named and tested; no new placeholder fields are assumed to exist today.

## Creation and identity rules

1. Preview identifies page count, physical size, example content and editable parts. Merely browsing writes nothing to the library.
2. Creation targets a new book. It does not replace the currently open book or apply a multipage starter over existing student work.
3. Parse and validate the entire starter, its version and required assets before publishing a library entry. Unsupported versions or missing bytes produce a readable failure and no partial book.
4. Generate a fresh book ID. Determine child-ID scope from actual consumers before implementation. Preserve document-local IDs when safely namespaced by book; if any mutable IDs must change, remap every dependent reference together. Never regenerate layer IDs independently of art-plane keys or caption/script references.
5. Mutable document objects cannot be shared between book copies. Identical immutable asset bytes may be deduplicated by hash, provided editing a placement or pixels writes new state and deleting one book cannot remove assets still used by another.
6. Saving a starter must be explicit. Creating from it, exporting a book, undoing a drawing or deleting a created book cannot overwrite the starter.
7. A new book has a fresh history. Adding a page layout or duplicating a starter page within an existing book must use the normal one-step undo/redo path. Do not make creation of an entire library book a drawing undo operation.
8. Cancel before creation leaves the library unchanged. A failed creation leaves no ghost thumbnail or missing-asset book. A second activation while creation is busy cannot produce duplicate books.
9. Include required image/texture/brush bytes in portable `.inkflo` export. Avoid absolute paths, live cloud URLs, identity-bearing example metadata and dependence on locally installed source applications. Use bundled fonts or explicitly identify font fallback.
10. First-release sizing uses the starter's designed trim. Do not promise arbitrary resizing of art, text, folds or bleed until those transformations have their own verified contract.

## Shared elements: later contract

The first three starters use independent copied pages. A later book-wide footer/number feature may reuse a book-local definition with separate page content/visibility overrides. An edit must say whether it affects this page or all pages using that definition. Detaching preserves appearance and creates independent objects. Cover and splash pages can opt out. Removing or reordering pages recomputes rendered page numbers from reader order. Definitions and overrides must survive `.inkflo` export/import without a catalog dependency.

Do not imitate a native application's inheritance structure. The documented frame/content distinction is useful behavior to test, not proof that its proprietary model should be copied.

## Starter A: photo diary

Six pages, half-letter 5.5 × 8.5 in, 300 dpi. Loose collage with replaceable sample images, editable captions and restrained paper texture. This is a six-page digital project; if saddle stitched, export must explain the added blank pages. Do not imply it is an eight-page home-print booklet.

1. Cover: title, author/date field, one image placement.
2. Opening memory: one large image and a short text frame.
3. A day in fragments: three overlapping placements and individual captions.
4. Details: two image placements, a quote and a small annotation.
5. Reflection: one image and a longer editable text frame.
6. Closing page: one small placement, closing words and credits.

First proof: replacing one photo preserves its designed crop/position and leaves the other placements and another book copy untouched. Optional example content is explicitly identified. Removing an example never removes another book's source asset.

## Starter B: cinematic comic

Four pages, US comic trim 6.625 × 10.1875 in, 300 dpi, left-to-right. Editable script prompts describe panel purpose; no prewritten student story or licensed character art.

1. Establish: a wide opening panel, then three smaller observational beats.
2. Conversation: alternating medium and close views with space for balloons.
3. Escalation: narrow beats leading to one dominant image.
4. Reveal: a large final panel with one small aftermath panel.

First proof: script-to-layout and caption references remain within the newly created book, including after panel edits, undo and reload. Panel prompts are editable guidance, not immutable captions. Reader order and reveal intent must agree with the exported page order.

## Starter C: eight-page personal mini-zine

Exactly eight reader-order pages at 2.75 × 4.25 in, 300 dpi, using Inkflo's existing one-Letter-sheet mini-zine format. Home-print fold/cut imposition belongs to the exporter, not the stored page order.

1. Cover: title, creator and small image area.
2. Introduction: who/what this zine is about.
3. A place: image and caption.
4. A moment: short comic or image sequence.
5. A collection: three small observations.
6. A reflection: image with editable prose or poem.
7. Closing thought and credits.
8. Back cover/contact field, empty by default.

First proof: mini-zine export yields the correct eight-page fold order; PDF, PSD ZIP and website remain in reader order. No identifying name, face, contact detail or support URL is baked into a classroom starter.

## Acceptance gates before shipping

| Gate | Test and expected result |
| --- | --- |
| Independent copies | Create A and B from one starter; change A's text, layout and pixels, save/reload both. B and the original starter remain unchanged. |
| Reference integrity | Verify all art-plane keys, group/panel anchors, script/caption links and placed-asset references resolve inside each created book. Exercise mixed groups and grouped captions. |
| Asset lifecycle | Two copies share identical bytes safely. Replace/edit in A, delete A, then reload B and export it offline. B remains complete. |
| New versus inserted | New starter creates one library entry with fresh history. Inserted/duplicated pages have one coherent undo/redo operation, including assets and metadata. |
| Cancel/failure | Cancel, missing asset, unsupported version, storage failure and double activation create no partial or duplicate library entries. |
| Editable content | Text is editable in Inkflo; image placeholders replace cleanly; optional example content is distinguishable from final work. |
| Round trip | `.inkflo` backup/reimport preserves content and internal references. PDF/PSD exports match appearance while clearly describing rasterized text. |
| Printing | Count and trim match catalog previews; six-page diary explains print blanks; mini-zine fold order is verified independently from reader order. |
| Usability | Desktop and phone can browse previews, cancel and create. Focus and status messages identify the new book and current save/export state. |

The initial text-copy probe passes only part of the first gate. All other new-starter gates remain proposed tests, not completed validation.

## Small implementation sequence

1. Define a versioned starter catalog around bundled `.inkflo` content, reusing current parsing, assets and starter import. Show previews, page count and trim before creation.
2. Prove creation isolation, asset lifetime and cancel/failure behavior before offering Save as starter.
3. Build the three original starter books and validate their page-by-page design and export outcomes.
4. Add user-saved starters once ownership is safe. Keep book-local repeated elements as a separate feature with explicit overrides.
