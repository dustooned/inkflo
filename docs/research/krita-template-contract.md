# Krita template ownership contract

Study date: 2026-12-03. Question: what does a template contain, and what becomes independent when a new document or comic page is created? This pass inspected the installed Krita 5.3.2.1 (git `0619060`) resources and readable Comics Project Management Tools (CPMT) Python. It did not execute Krita or observe a native save/reopen. No proprietary artwork or implementation code is proposed for Inkflo.

## Finding

Krita provides a useful model for **a rich document copied at creation**, distinct from **a project that orders independently stored page files**. The inspected paths do not establish cross-page master inheritance. A copied page can still contain internal dependencies: the installed US comic template contains a clone linked to a vector-mask layer inside that same document.

## Evidence ledger

Local labels below identify this study's ordinary resource/source reads; they are not REA-engine Evidence IDs. The full selected-source paths, SHA-256 hashes and byte lengths are in `.rea-work/book-template-contract/krita/source-manifest.json`. XML structure and archive-member inventories are in `template-structure.json`; pixel, SVG artwork and previews were not extracted.

| Label | Evidence and boundary | Conclusion |
| --- | --- | --- |
| K1 — observed packaged resource | `C:/Program Files/Krita (x64)/share/krita/templates/comics/a4_waffle_grid.desktop`, lines 1–5, and its `.source/a4_waffle_grid.kra` ZIP/XML | The chooser descriptor identifies a name/icon and points to a complete `.kra`. The selected KRA declares 2480 × 3508 px, approximately 300 dpi, RGBA/sRGB; it includes a group, Grid, Color, Ink and Background paint layers, with Grid and Background locked. It is richer than a page-division preset. |
| K2 — observed packaged resource | `.source/Comics-USTemplate.kra`, `maindoc.xml` and member list | This 2008 × 3071 px, 300 dpi document contains a group, Ink/Color/Sketch paint layers, a locked Background, a `shapelayer` named Mask, and a `clonelayer` whose `clonefromuuid` matches that Mask's UUID. The archive contains the Mask's SVG. This is structural evidence of an internal relation, not proof of clone behavior in a fresh native copy. |
| K3 — observed shipped source | `.../pykrita/comics_project_management_tools/comics_template_dialog.py`, lines 105–130 and 306–365 | Project templates are discovered as `.kra` files; import copies selected files to the template directory. The simple creator builds an RGBA/U8 document at selected DPI with a locked colored Background, editable Sketch layer and locked visible guides derived from margins/bleeds, then exports it to `.kra`. |
| K4 — observed shipped source | `comics_project_manager_docker.py`, lines 585–698 | Default-page creation remembers `singlePageTemplate`; explicit template creation always asks. `add_new_page` chooses a new numbered `.kra` destination, opens the template, changes filename/name, saves, and registers the page. A destination that already exists is opened instead. New page entries store the new page URL, not a master/template reference. |
| K5 — observed shipped source | Same manager, lines 709–724; `comics_project_setup_wizard.py`, project setup/writeConfig | Page order is serialized from model row order into a JSON `pages` array. The project stores paths for pages/templates/exports and a UUID, separately from page contents. The actual setup writer uses singular `comicConfig.json`; installed/public prose sometimes says `comicsConfig.json`. |

**Documented:** Krita's manual describes templates as regular KRA documents presented through a dedicated chooser; saving the current image as a template retains document settings, layers and their contents. It also describes internal clone/vector arrangements in comic templates. See [Krita Templates](https://docs.krita.org/en/user_manual/templates.html).

**Documented:** CPMT's guide describes the comic project as page files plus project metadata, with a remembered default template and alternatives for covers and spreads. It describes template import as copying into the project's template directory, and removing a listed page without deleting its file. See [official CPMT README](https://github.com/KDE/krita/blob/master/plugins/python/comics_project_management_tools/README.md), corroborated by the installed `README.html`.

**Inference:** Because the template is opened and saved to another filename and subsequent page access uses that new path, editing the new page should leave the source template and sibling pages unchanged. This is supported by the explicit source call sequence; it is not a witnessed UI result. Internal layer UUID relations should remain valid inside the copy, but native copy/remap details are unverified.

## Boundaries that matter

- A template document and a comic project are different units. This study found single-page/spread document bases and a project list; it did not find a packaged multi-page book-template format or a live cross-page master contract in the selected paths.
- Do not infer that every asset in every KRA is embedded from these two samples. The selected samples contain their layer data and profiles, and one contains SVG. Linked reference images, fonts, external-file layers and missing resources need separate tests.
- Do not infer sharing between separate documents from an internal clone relation. Local repetition can be preserved without coupling two books to one mutable template.
- Avoid copying CPMT's existing-page import behavior as a UX assumption: its comment says existing files are not copied, but `slot_add_page_from_url`, lines 548–552, actually contains `shutil.move`. This branch was read, not executed; its condition is not a model for Inkflo import ownership.
- File-name collisions are significant: `add_new_page` opens an existing numbered destination. Inkflo should explicitly avoid accidental reuse rather than treating this as desirable template behavior.

## Proposed Inkflo acceptance contract — design choices

These are Inkflo choices informed by the evidence, not claims about Krita.

1. **Rich snapshot.** A template package includes versioned metadata, ordered page definitions, trim/print settings, layout cuts, groups/layers, text/balloons, paper treatments, optional starter art and a manifest of required assets. Choosing a template previews its page count and contents before creation.
2. **Independent creation.** Creating book A and book B from template T gives each a new book identity and independent mutable state. Determine child-ID scope before requiring ID regeneration: safely book-scoped identifiers can remain; identifiers that must change require a complete reference remap. Editing or deleting A must not alter T or B. Immutable asset bytes may be hash-deduplicated; replacing an asset's use in A must not mutate B. The companion Inkflo contract records the existing starter-import text-isolation probe.
3. **Internal dependencies survive.** A cloned/linked relationship supported by Inkflo must point to its source inside the new book, including any remap required by identifier scope. Unsupported relationships require an explicit preserved-appearance fallback or rejection; they must not silently point back into a template library or another book.
4. **Order belongs to the book.** The created book receives a page-order array. Reordering/deleting pages changes that book only. A repeated page layout is a copy, not an implicit subscription to template changes.
5. **Portable assets.** All required template assets are resolved before creation completes. A newly created book must survive `.inkflo` export, library removal, import on another device and offline reopen with its supported artwork intact. Missing optional images appear as clearly labeled placeholders; missing required assets produce a reviewable error before mutation.
6. **Repeated elements are explicit.** First version: independent copies of recurring headers/footers/art. Future masters, if added, belong to the new book, with an explicit detach/override action. Editing a book-local master may affect its assigned pages, never the saved template or another book.
7. **Atomic lifecycle.** Cancel leaves no partial book/assets. Creation saves one complete new book; a failure does not leave a library card pointing at missing assets. Inserting template pages into an existing book is one undoable action, with redo and save/reopen restoring content, IDs, references and order.

Acceptance fixture: a template with a front cover, one page containing two text areas and an image placeholder, a repeated footer and a back cover. Create A/B, fill A's placeholder, edit its text/footer and reorder its middle pages. Confirm B/T unchanged, confirm A's internal references, then export/import A offline. This tests ownership before investing in the photo-diary, cinematic-comic and eight-page-zine starter content.

## Remaining unknowns

Native ordinary-template and CPMT copy/edit/reopen behavior was not exercised. External references and font portability were not tested. Clone UUID regeneration across independent KRA documents was not established. Cross-page masters and a native whole-project template feature were not established by this bounded source/resource pass. These limits should travel with any implementation handoff.
