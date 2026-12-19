# Publishing handoff

Export → Easy → Publishing ZIP creates a whole-book handoff, with a current-page option. Advanced → Publishing also offers custom page ranges and resolution. The default is all pages in a ZIP:

- One multipage PDF, in reader order, with each page's own trim dimensions.
- One layered PSD per page in `pages/`.
- `lettering.txt` with original balloon and text-frame content to copy into new text frames.
- `pages.json` with original page numbers, PSD paths, dimensions in inches and export DPI.
- `README.txt` with placement instructions and format limitations.

Choose PDF in Easy, or Multipage PDF in Advanced → Publishing, to download only the PDF. Reversed ranges export in book order. Single-page packages still download a ZIP, including their one-page PDF and PSD. No binding blanks, imposition, bleed or crop marks are added. Choose Print in Easy, or Advanced → Print it, for press-oriented output.

The Export center starts in Easy, with one export job, essential controls, a first-page preview, file summary and download button. Easy covers PDF, one-page images, print, layered PSDs, publishing ZIPs, scrolling comics, websites, CBZ and editable book backups. Advanced retains all existing tabs, including separations, layers, two-ink plates, 2Dope, game packages, cover wraps and website support links. The mode is remembered on this device. Shared page ranges, resolution and other underlying settings survive mode changes; custom ranges open Advanced. All controls lock during export and restore their prior enabled state afterwards. Print checks remain visible in Easy with a link to the detailed review.

`e2e/export-easy.e2e.mjs` checks mode defaults and persistence, shared ranges/resolution, a PDF download, the nine easy jobs, asynchronous export locking, and desktop/phone layout. The publishing test also checks Advanced on a phone; the website tests still cover local and hosted readers through Advanced.

The PDF contains a rendered image on each page. It preserves appearance, not live type or vector objects. PSDs retain artwork layers and panel folders, but lettering, text frames, vector ink and tones are rasterized. Hidden artwork layers may be present. Preserve an `.inkflo` backup to edit the original script, captions and cuts. A native layout document with editable text frames is outside this export's scope.

InDesign: create a document at the listed sizes, then place the PDF pages or link the PSD files. Show Import Options selects PDF pages or PSD layer visibility. Edit PSD artwork in an image editor and update the document's links.

Affinity: open the PDF for the multipage reference, or open each PSD for layered artwork editing. Place the PSDs into a matching multipage document to assemble a publication. Check clipping and masks in the receiving app before production.

Implementation: `src/io/publishingexport.ts`, `src/ui/exportdialog.ts`. This also fixes PSD text frames being visible in the composite but absent from its layers by adding a Text frames raster layer beneath lettering and artist marks.

Validation: `e2e/publishing.e2e.mjs` decodes the exported PDF with PDF.js and the PSDs with ag-psd, checks mixed page sizes and order, verifies artwork pixels and text-frame layer pixels, checks the single-page PDF path, and downloads through the real dialog. Typecheck, production build and nine existing PSD/typesetting tests passed. Native InDesign/Affinity import and large-book memory use have not been tested.

References: [Adobe graphics import](https://helpx.adobe.com/in/indesign/desktop/create-and-organize-pages/import-and-convert-file-to-indesign/import-files-graphics-metadata.html), [Affinity placing content](https://www.affinity.studio/help/media-place-images/).
