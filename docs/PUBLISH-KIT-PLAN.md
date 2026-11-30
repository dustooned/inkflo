# Publish Kit: build plan (M5)

Spec: [../PLAN.md](../PLAN.md) §5, [BUILD-HANDOFF.md](BUILD-HANDOFF.md) §M5. Status: **built 2026-11-29**; see BUILD-STATUS.md for what is verified.

**Done when:** the zip unzips, `index.html` opens from `file://`, and the folder deploys to
GitHub Pages (at a `/repo-name/` subpath) with no edits.

## Version 1

A new **Website** tab in the Export center.

```
<stem>-website/
  index.html           reader (static, never needs editing)
  support.html         only if support links are filled in
  data/support.js      (with support.html)
  data/comic.js        window.COMIC = { …plain JSON… }
  theme/theme.css      design tokens only
  assets/pages/001-<crc32>.webp
  README-PUBLISH.md    Netlify Drop and GitHub Pages steps
  UPDATE.md            how to add or replace pages
  .nojekyll
```

- **Reader:** one page at a time, or a scrolling column for vertical books. Right-to-left follows
  `printOf(book).rtl`. Arrow keys, tap, swipe, `#p=3` links, fits a phone.
- **Pages:** trim size, 1600 px wide by default, WebP (JPG or PNG selectable), drawn by
  `renderPage(…, { printOnly: true })`. No pencil, no print blanks.
- **Theme:** one, light and dark.
- **Support:** Patreon, Ko-fi, Gumroad, Discord, newsletter. A label and an `https://` link each.
- **Dialog:** page range, image setup, support links, page thumbnails, size estimate.

## Changes from the spec

- **`data/comic.js`, not `comic.json`.** Browsers block `fetch` of a local JSON file, so a JSON
  file would break the `file://` requirement. The `.js` file holds the same JSON, still hand-editable.
- **No GitHub Actions workflow in v1.** "Deploy from branch" needs none.

## Safety rules

- Script beat descriptions and panel intent are private notes and are **not** published. Image
  `alt` text uses the page number, page title and lettering text.
- The reader writes book text with `textContent`, never `innerHTML`. `<` is escaped in the `.js` files.
- Support links must be `https:`; anything else is refused with a plain message.

## Build slices (one commit each)

| # | Slice | Files | Check |
|---|---|---|---|
| 1 | Pure kit builder: data files, reader, theme, docs, file list | `src/io/publishkit.ts`, `publishkit.test.ts` | unit: names, escaping, link rules, no private notes, relative paths only |
| 2 | Render pages and zip; Website tab | `publishkit.ts`, `src/ui/exportdialog.ts` | typecheck; export the starter comic |
| 3 | Support links saved on the book | `src/doc/model.ts`, `src/doc/schema.ts`, tab | unit: save/load, undo. Additive `book.web`, no schema bump |
| 4 | Browser test and manual section | `e2e/publish.e2e.mjs`, `public/manual/index.html`, BUILD-STATUS | e2e: unzip, open over `file://` and under a subpath; flip, RTL, vertical, no console errors |

Reuse: `writeZip` and `crc32` (`engine/io/zip.ts`), `encodeImage`, `webSize` (`io/webimage.ts`),
`bookFileStem`, `pagesIn`.

## Not in v1

The six themes, `motion.html`, `feed.xml`, `sitemap.xml`, social preview images, thumbnails,
chapters and "new chapter" badge, tier tables, class gallery.

## Not verifiable here

A real GitHub Pages or Netlify upload (needs your account), Safari WebP encoding, and a real phone.
Check the current upload limits of both hosts when writing `README-PUBLISH.md`.
