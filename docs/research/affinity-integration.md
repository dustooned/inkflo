# Affinity interoperability for Inkflo

## What works today

**Observed in Affinity 3.3.3.5004 on Windows.** Affinity opened Inkflo's classroom sample The Last Train as a 1,988 × 3,056 PSD. The two panel groups, panel border artwork, and lettering were visible. Re-exporting through **PSD (preserve accuracy)** with **Compatibility mode** enabled produced a PSD with a saved composite. Inkflo's PSD inspection accepted five supported pixel layers: two Ink layers, Paper, Panel borders and gutters, and Lettering. Both named panel groups survived in the re-exported file. Empty groups were dropped. A browser smoke test imported the Affinity export through Home → From PDF/PSD and confirmed that all five image layers and both named groups survived a reload.

**Observed in Inkflo.** [Export for drawing](../../src/ui/exportdialog.ts) already makes a layered PSD for one page or a ZIP of PSDs for a range. [Import pages](../../src/ui/pageimport.ts) can add one or more pages, and Home → From PDF/PSD can start a book. [Place image](../../src/ui/imageplacement.ts) already puts a transparent PNG into a panel or on a page. **Replace image** (shipped in PR #14) swaps a placed image for a revised PNG with a preview and one atomic undo step. The current workflow therefore supports sending a page to Affinity and swapping revised artwork back in place.

**Fidelity limits.** The classroom sample contained raster lettering and no PSD group masks. Mask behavior in Affinity's drawing-template workflow still needs a dedicated test. Inkflo imports supported PSD layers as pixels and uses the saved composite when it detects masks, clipping, unsupported blending, adjustments, or effects. Affinity artwork imported as a PDF page is also rasterized. [Inkflo PSD inspection](../../src/io/psdimport.ts) · [Inkflo page import](../../src/io/pageimport.ts) · [Affinity export settings](https://www.affinity.studio/help/sharing-export-settings/)

## Integration priorities

| Priority | Inkflo addition | Use in class |
| --- | --- | --- |
| 1 (shipped) | **Replace placed artwork.** Select a placed image and choose a revised PNG. Show the placement preview before applying it. Reuse the existing image decoder, layer storage, and history. | A student paints a panel in Affinity, exports a transparent PNG, and swaps the image after critique. Their original panel and lettering stay editable in Inkflo. |
| 2 | **Batch import artwork by name.** Preview a group of Affinity Slice Studio PNG exports and map each to an existing placed image or panel. Show ambiguous names and let the student assign them before importing. | A student updates three backgrounds or motion-comic cutouts in one pass. Affinity already supports simultaneous artboard exports. [Affinity artboard exports](https://www.affinity.studio/help/artboards-artboards-export/) |
| 3 | **Reusable SVG artwork.** Start with simple self-contained shapes used for sound effects, balloons, props, or logos. Add a bounded import path and a PNG fallback for artwork using unsupported SVG features. | Students reuse vectors authored in Affinity across books and panels. The current page and placement pickers accept raster images for this workflow. [Affinity export settings](https://www.affinity.studio/help/sharing-export-settings/) |
| Later | **Optional Affinity export script.** Test a user-run JavaScript script that exports named artboards or selections and writes a small manifest for Inkflo. Give the manifest stable panel or layer IDs when they are available, with filenames for display. | This can reduce repeated exporting after the manual workflow is proven. Affinity's beta SDK documents document export and area selection. [Export API](https://sdk.affinity.studio/33000/js/apis/DocumentApi/export.html) · [Export areas](https://sdk.affinity.studio/33000/js/apis/FileExportAreaApi/index.html) |

For a student starting from a finished cover or spread, a rendered PDF already provides a page-level handoff. For artwork they still need to paint, a layered RGB PSD with Compatibility mode is the path to test. For revisions inside an existing Inkflo page, transparent PNG is the smallest useful exchange.

## First acceptance test (for Replace image; implemented, manual Affinity round-trip not yet re-run)

1. Place a transparent panel PNG in an Inkflo page, move it, rotate it, and add a caption above it. Export a same-aspect-ratio revision in Affinity with distinguishable colors.
2. Select **Replace image** and choose the revision. Show the updated image inside the existing panel clipping with the same center, physical size, rotation, and crop. Keep the layer identity, order, credit, and caption so the revision lands where the original lived.
3. Make the swap one undo step for both pixels and metadata. Confirm undo, redo, save, and reload. Cancelling the file picker or choosing a corrupt file leaves the current image intact. A different aspect ratio offers a preview with a fit or fill decision before applying it.

## Automation and native files

**Observed in REA.** The installed package contains scripting and MCP libraries. The MCP DLL's PE export table includes script execution, script-library, and selection and spread rendering handlers. Windows also registers Affinity file associations and an open-file protocol. These are static observations. A browser-compatible launch or live-sync contract remains unverified.

**Documented.** Affinity exposes beta JavaScript scripting for explicit runs inside the app and offers a separate desktop AI connector for Claude. The public SDK reviewed here documents in-app document access and export. Direct `.af` import is available in specific partner applications such as DaVinci Resolve. For Inkflo, native document support depends on finding a vendor-supported reader or partner route. The project sample `inkflo.af` was rejected as an unsupported target by REA's artifact inspector. [Affinity scripting](https://www.affinity.studio/help/scripting-in-affinity/) · [Affinity SDK](https://sdk.affinity.studio/) · [Partner integrations](https://www.affinity.studio/integrations)

The REA bundle, sample digests, and Affinity re-export are in the project's local `.rea-work/affinity-3.3.3/` evidence folder.
