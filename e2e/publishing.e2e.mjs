import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); server?.stop(); });

it('exports ordered mixed-size pages as a PDF and layered PSD publishing package', async () => {
  const d = await openDesk(browser, server.url, 'draw');
  const result = await d.page.evaluate(async () => {
    const s = window.__inkflo;
    const { newPage, newLayer } = await import('/src/doc/model.ts');
    const { DEFAULT_TYPE } = await import('/src/render/typeset.ts');
    const { exportPublishing } = await import('/src/io/publishingexport.ts');
    const { readZip } = await import('/src/engine/io/zip.ts');
    const { getDocument, GlobalWorkerOptions } = await import('/node_modules/pdfjs-dist/build/pdf.mjs');
    GlobalWorkerOptions.workerSrc = '/node_modules/pdfjs-dist/build/pdf.worker.mjs';
    const ag = await import('/node_modules/.vite/deps/ag-psd.js');
    const readPsd = ag.readPsd ?? ag.default.readPsd;
    s.book.pages[0].widthIn = 2;
    s.book.pages[0].heightIn = 3;
    const first = s.book.pages[0];
    const ink = newLayer('ink');
    ink.name = 'Orange artwork';
    first.groups.find((g) => g.kind === 'background').layers.push(ink);
    const art = s.ensureArt(first);
    await s.residency.pin(art);
    const plane = document.createElement('canvas');
    plane.width = art.width; plane.height = art.height;
    const g = plane.getContext('2d');
    g.fillStyle = '#ff8000'; g.fillRect(0, 0, plane.width, plane.height);
    art.planes[ink.id] = plane;
    s.residency.unpin(art);
    s.book.pages.push({ ...newPage(), widthIn: 3, heightIn: 2,
      texts: [{ ...DEFAULT_TYPE, id: 'text', x: 0.2, y: 0.2, w: 2.5, h: 1.5, text: 'Editable source words' }] });
    const blob = await exportPublishing(s, { from: 2, to: 1 }, 72, 'package', () => {});
    const archive = await readZip(new Uint8Array(await blob.arrayBuffer()));
    const files = [...archive.entries()].map(([name, data]) => ({ name, data }));
    const text = (name) => new TextDecoder().decode(files.find((f) => f.name === name).data);
    const manifest = JSON.parse(text('pages.json'));
    const pdfFile = files.find((f) => f.name.endsWith('.pdf'));
    const task = getDocument({ data: pdfFile.data.slice() });
    const pdf = await task.promise;
    const sizes = [];
    for (let n = 1; n <= pdf.numPages; n++) sizes.push((await pdf.getPage(n)).getViewport({ scale: 1 }).viewBox);
    const pdfPage = await pdf.getPage(1), viewport = pdfPage.getViewport({ scale: 1 });
    const preview = document.createElement('canvas');
    preview.width = viewport.width; preview.height = viewport.height;
    await pdfPage.render({ canvasContext: preview.getContext('2d'), viewport }).promise;
    const pixel = [...preview.getContext('2d').getImageData(72, 108, 1, 1).data];
    await task.destroy();
    const psds = files.filter((f) => f.name.endsWith('.psd')).map((f) => {
      const p = readPsd(f.data, { skipCompositeImageData: true, useImageData: true });
      return { w: p.width, h: p.height, layers: p.children.map((l) => l.name),
        hasTextPixels: p.children.some((l) => l.name === 'Text frames' && l.imageData?.data.some((n, i) => i % 4 === 3 && n > 0)),
        hasArtwork: p.children.some((l) => l.children?.some((c) => c.name === 'Orange artwork' && c.imageData)) };
    });
    const single = await exportPublishing(s, { from: 2, to: 2 }, 72, 'pdf', () => {});
    const singleTask = getDocument({ data: new Uint8Array(await single.arrayBuffer()) });
    const singlePdf = await singleTask.promise;
    const singleCount = singlePdf.numPages;
    await singleTask.destroy();
    return { names: files.map((f) => f.name), manifest, sizes, psds, pixel, singleCount, lettering: text('lettering.txt'), readme: text('README.txt') };
  });
  assert.deepEqual(result.manifest.pages.map((p) => p.page), [1, 2]);
  assert.deepEqual(result.sizes, [[0, 0, 144, 216], [0, 0, 216, 144]]);
  assert.deepEqual(result.psds.map((p) => [p.w, p.h]), [[144, 216], [216, 144]]);
  assert.ok(result.psds[1].layers.includes('Text frames'));
  assert.ok(result.psds[1].hasTextPixels);
  assert.ok(result.psds[0].hasArtwork);
  assert.deepEqual(result.pixel, [255, 128, 0, 255]);
  assert.match(result.lettering, /Editable source words/);
  assert.match(result.readme, /does not contain editable text/);
  assert.equal(result.singleCount, 1);
  // Exercise the actual dialog and download, including the default whole-book scope.
  await d.page.evaluate(async () => {
    const { openExport } = await import('/src/ui/exportdialog.ts');
    openExport(window.__inkflo, 'publishing');
  });
  const dialog = d.page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
  assert.equal(await dialog.getByLabel('Last page', { exact: true }).inputValue(), '2');
  await dialog.getByLabel('Resolution', { exact: true }).selectOption('150');
  await dialog.getByLabel('Publishing format').selectOption('pdf');
  const download = d.page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download multipage PDF', exact: true }).click();
  assert.match((await download).suggestedFilename(), /publishing-pages-1-2\.pdf$/);
  await dialog.getByText(/Saved to your downloads/).waitFor();
  await d.page.setViewportSize({ width: 390, height: 844 });
  const tabBox = await dialog.getByRole('button', { name: 'Publishing', exact: true }).boundingBox();
  assert.ok(tabBox.x >= 0 && tabBox.x + tabBox.width <= 390, 'Publishing tab remains reachable on phones');
  await dialog.getByRole('button', { name: 'Publishing', exact: true }).click();
  await dialog.getByRole('button', { name: 'All pages', exact: true }).click();
  assert.equal(await dialog.getByLabel('First page', { exact: true }).inputValue(), '1');
  assert.equal(await dialog.getByLabel('Last page', { exact: true }).inputValue(), '2');
  assert.deepEqual(d.errors, []);
  await d.context.close();
});
