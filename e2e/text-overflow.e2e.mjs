import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { after, before, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); server?.stop(); });

it('opens the exact overflowing frame, clears after resizing, restores on undo and survives reload', async () => {
  const d = await openDesk(browser, server.url, 'print');
  await d.page.evaluate(async () => {
    const { DEFAULT_TYPE } = await import('/src/render/typeset.ts');
    const s = window.__inkflo, p = s.book.pages[0];
    s.editPage(p, 'Overflow fixture', ['texts'], (page) => { page.texts = [
      { ...DEFAULT_TYPE, id: 'wide', x: 0.5, y: 0.5, w: 1, h: 1, size: 16, text: 'W'.repeat(100) },
      { ...DEFAULT_TYPE, id: 'tiny', x: 0.5, y: 2, w: 1, h: 0.03, size: 16, text: 'MMMM' },
      { ...DEFAULT_TYPE, id: 'same-words', x: 0.5, y: 3, w: 4, h: 1, size: 16, text: 'MMMM' },
    ]; });
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  const inspector = d.page.getByRole('complementary', { name: 'Inspector' });
  await inspector.getByRole('button', { name: /Text frame 1: some text does not fit/ }).waitFor();
  await inspector.getByRole('button', { name: /Text frame 2: some text does not fit/ }).click();
  await d.page.waitForURL(/\/caption\/text\/tiny$/);
  await inspector.getByLabel('Text', { exact: true }).waitFor();
  assert.equal(await inspector.getByLabel('Height', { exact: true }).inputValue(), '0.03');
  assert.equal(await inspector.getByLabel('Text', { exact: true }).inputValue(), 'MMMM');
  await inspector.getByText(/Some text does not fit/).waitFor();
  await mkdir('node_modules/.cache', { recursive: true });
  await d.page.screenshot({ path: 'node_modules/.cache/text-overflow-desktop.png' });
  await inspector.getByLabel('Height', { exact: true }).fill('1');
  await inspector.getByLabel('Height', { exact: true }).press('Tab');
  assert.equal(await inspector.getByText(/Some text does not fit/).isVisible(), false);
  await d.page.goto(`${server.url}#desk/${d.ids[0]}/${d.ids[1]}/print`);
  await inspector.getByRole('button', { name: /Text frame 1:/ }).waitFor();
  assert.equal(await inspector.getByRole('button', { name: /Text frame 2:/ }).count(), 0);
  await d.page.evaluate(() => window.__inkflo.undo());
  await inspector.getByRole('button', { name: /Text frame 2:/ }).waitFor();
  await d.page.evaluate(() => window.__inkflo.saver.flush());
  await d.page.reload();
  await inspector.getByRole('button', { name: /Text frame 2:/ }).waitFor();
  const texts = await d.page.evaluate(() => window.__inkflo.book.pages[0].texts.map((f) => f.text));
  assert.deepEqual(texts, ['W'.repeat(100), 'MMMM', 'MMMM']);
  assert.deepEqual(d.errors, []);
  await d.context.close();
});

it('shows print checks in Easy and Advanced, then selects the right page on a phone', async () => {
  const d = await openDesk(browser, server.url, 'script');
  const second = await d.page.evaluate(async () => {
    const { DEFAULT_TYPE } = await import('/src/render/typeset.ts');
    const { openExport } = await import('/src/ui/exportdialog.ts');
    const s = window.__inkflo;
    s.addPage();
    for (const p of s.book.pages) s.editPage(p, 'Overflow fixture', ['texts'], (page) => {
      page.texts = [{ ...DEFAULT_TYPE, id: 'same-id', x: 0.5, y: 0.5, w: 1, h: 0.03, size: 16, text: p === s.book.pages[0] ? 'FIRST PAGE' : 'SECOND PAGE' }];
    });
    openExport(s, 'print');
    return s.book.pages[1].id;
  });
  const dialog = d.page.getByRole('dialog', { name: 'Export center' });
  await dialog.getByRole('button', { name: 'Review print checks', exact: true }).click();
  const reviews = dialog.locator('.print-review-page');
  await dialog.getByText(/2 pages to review/).click();
  await d.page.setViewportSize({ width: 390, height: 844 });
  await reviews.filter({ has: d.page.getByRole('button', { name: 'Review page 2', exact: true }) }).getByRole('button', { name: /Text frame 1:/ }).click();
  await d.page.waitForURL(new RegExp(second + '/caption/text/same-id$'));
  const text = d.page.getByRole('complementary', { name: 'Inspector' }).getByLabel('Text', { exact: true });
  await text.waitFor();
  assert.equal(await text.inputValue(), 'SECOND PAGE');
  await d.page.screenshot({ path: 'node_modules/.cache/text-overflow-phone.png' });
  assert.deepEqual(d.errors, []);
  await d.context.close();
});

it('uses the same loaded text layout for checks, PNG, PDF and PSD without changing the source', async () => {
  const d = await openDesk(browser, server.url, 'script');
  const result = await d.page.evaluate(async () => {
    const s = window.__inkflo, page = s.book.pages[0];
    const { DEFAULT_TYPE, measureTypeLayout, drawTypeFrame } = await import('/src/render/typeset.ts');
    const { printChecks } = await import('/src/ui/printchecks.ts');
    const { pageFontsReady } = await import('/src/render/fonts.ts');
    const { exportPublishing } = await import('/src/io/publishingexport.ts');
    const { exportWebImage } = await import('/src/io/webimage.ts');
    const { pagePsd } = await import('/src/io/psd.ts');
    const { getDocument, GlobalWorkerOptions } = await import('/node_modules/pdfjs-dist/build/pdf.mjs');
    GlobalWorkerOptions.workerSrc = '/node_modules/pdfjs-dist/build/pdf.worker.mjs';
    page.widthIn = 3; page.heightIn = 3;
    const f = { ...DEFAULT_TYPE, id: 'font-text', x: 0.25, y: 0.25, w: 1, h: 1, font: 'comic-neue', size: 14, padding: 0.05, text: '👩🏽‍🎨' + 'word'.repeat(25), dropCap: 3 };
    page.texts = [f];
    const original = f.text;
    // Start from the actual exporter, before explicitly requesting font readiness.
    const png = await exportWebImage(s, page, 216);
    await pageFontsReady(page);
    const canvas = document.createElement('canvas');canvas.width = canvas.height = 216;
    const drawn = drawTypeFrame(canvas.getContext('2d'), f, 72);
    const checked = printChecks(s.book, page).filter((c) => c.code === 'text-overflow');
    const psd = pagePsd(s.book, page, null, 72, 'art');
    const pngCanvas = document.createElement('canvas');pngCanvas.width = pngCanvas.height = 216;
    pngCanvas.getContext('2d').drawImage(await createImageBitmap(png), 0, 0);
    const pngPixels = pngCanvas.getContext('2d').getImageData(0, 0, 216, 216).data;
    const pdf = await exportPublishing(s, { from: 1, to: 1 }, 72, 'pdf', () => {});
    const task = getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) });
    const doc = await task.promise, pdfPage = await doc.getPage(1);
    const pdfCanvas = document.createElement('canvas');pdfCanvas.width = pdfCanvas.height = 216;
    await pdfPage.render({ canvasContext: pdfCanvas.getContext('2d'), viewport: pdfPage.getViewport({ scale: 1 }) }).promise;
    const pdfPixels = pdfCanvas.getContext('2d').getImageData(0, 0, 216, 216).data;
    let pngDiff = 0, pdfDiff = 0;
    for (let i = 0; i < pngPixels.length; i++) {
      if (Math.abs(pngPixels[i] - psd.imageData.data[i]) > 3) pngDiff++;
      if (Math.abs(pdfPixels[i] - psd.imageData.data[i]) > 3) pdfDiff++;
    }
    await task.destroy();
    return { drawn: drawn.overset, measured: measureTypeLayout(f).overset, issues: checked.map((c) => c.target),
      drop: drawn.drop.text, unchanged: f.text === original, pngDiff, pdfDiff };
  });
  assert.equal(result.drawn, true);
  assert.equal(result.measured, true);
  assert.equal(result.issues.length, 1);
  assert.equal(result.drop, '👩🏽‍🎨');
  assert.equal(result.unchanged, true);
  assert.equal(result.pngDiff, 0);
  assert.equal(result.pdfDiff, 0);
  assert.deepEqual(d.errors, []);
  await d.context.close();
});
