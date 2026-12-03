# Affinity: template copy and master-page ownership

2026-12-03. Focus: what is copied when creating a book, and what remains shared? This is a bounded static study plus official documentation, not a native UI test or an implementation recipe.

## Observed shipped artifact

Installed Affinity 3.3.3.5004, `App/Serif.Affinity.dll` under `C:/Program Files/WindowsApps/Canva.Affinity_3.3.3.5004_x64__8a0j1tnjnt4a4`.

- SHA-256: `85a65ce5053e0c6757252e3632e535c21a1a32a5876e39b1847485d0017f5a72`.
- MVID: `3df9b830-eb91-484c-92a5-50e196a2ec88`.
- The four-type inspection completed without metadata coverage issues. Its parent Evidence is `ev_8dcda204754dc17a8fc9dafebc1798702cb015e2877ed768cd6517014f80e563`.
- `ExportTemplateCommand.Execute`, MethodDef `0x060036bb`, reads template-folder settings, uses the `.aftemplate` extension, calls `ShowSaveTemplateDialog` at IL offset 135, and calls the external `InteropService.SaveDocumentAsCopy` at IL offset 160. This establishes an export-as-copy call site, not the internal save implementation or the treatment of linked images.
- `NewDocumentFromTemplateCommand.Execute`, MethodDef `0x0600375a`, calls `ShowNewDocumentDialogWithCategory` at IL offset 7. It establishes a template-category entry point; it does not by itself prove new-document identity or asset independence.
- `ApplyMasterDialog` and `MasterPlacementDialog` load separate XAML resources. Their presence establishes UI surfaces, not inheritance behavior.

Call-site view: `ev_3f13dc1724d1f8b04329140fd831e4aeb5fbfce928dd0acb2819cfc0b2e9dd6d`. Literal-string view: `ev_8b0a72025737afacab9d3620b6b7a57ac60213bb032bbaa00974c646938c948d`.

An initial assembly-wide member pass exceeded its 64 MiB representation allowance after admitting 1,650 type rows. Its member collections are incomplete. That inventory was used only to select the four exact types above; the focused successful pass supports the call-site claims. No conclusion about absence or full application behavior follows from that broad pass.

## Documented behavior

Affinity distinguishes document creation from reuse inside a document. Its [new-document guide](https://www.affinity.studio/help/get-started-new-document/) lists presets and templates as creation sources. The copy semantics of opening an arbitrary `.aftemplate`, and whether linked resources are embedded, were not independently established in the current official material inspected here.

The official [master-page guide](https://www.affinity.studio/help/pages-master-pages/) describes shared layouts within a document: changing the master updates the pages using it. The [master-content guide](https://www.affinity.studio/help/pages-edit-master-page-content/) distinguishes inherited frame geometry from page-local text and image content. A placeholder can be empty or contain example content; changing that content on one page leaves the master and sibling pages alone. The [detach/link guide](https://www.affinity.studio/help/pages-detach-link-master-pages/) permits local geometry changes after detaching, or editing the master through a linked instance to update other uses.

These are documented semantics, not observed execution of this installed build. The native UI automation issue from the publishing test was not bypassed or used as evidence.

## Inkflo choice

Use a complete book snapshot for a starter and make the resulting book independent. Treat reusable layout-only page templates as a different operation. If live repeated elements are added later, store their definitions inside each book, with an explicit edit-all versus change-this-page action. Do not make a saved library template a hidden live dependency of created books.

The first release needs copied editable text and image placements, not a complete master-page engine. Export fidelity is a separate acceptance boundary: the current PDF is a page image and PSD text is rasterized, even when Inkflo text remains editable.

## Evidence and unknowns

Portable REA bundle: `.rea-work/book-template-contract/affinity/evidence.json`; companion provenance: its `README.md`. This study did not launch or mutate Affinity documents. Native template save/new/reopen, master overrides, external-link packaging, missing-font fallback and edited-content migration remain unverified. No proprietary code, XAML or artwork is included in the app.
