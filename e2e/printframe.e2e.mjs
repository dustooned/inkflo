// Print frame: the crop gap and per-page print settings, checked in the Print desk and in the PDFs it makes.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { chromium, openDesk, settle, startServer } from './harness.mjs';

let server;
let browser;
before(async () => {
  server = await startServer();
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server?.stop();
});

/** The PDF made by `fn` in io/printexport.ts: each page's boxes in points, and its drawing commands. */
async function pdfPages(page, fn, options) {
  const base64 = await page.evaluate(async ([name, opt]) => {
    const lib = await import('/src/io/printexport.ts');
    const blob = await lib[name](window.__inkflo, opt);
    return await new Promise((done) => {
      const r = new FileReader();
      r.onload = () => done(r.result.split(',')[1]);
      r.readAsDataURL(blob);
    });
  }, [fn, options]);
  const bytes = Buffer.from(base64, 'base64');
  const text = bytes.toString('latin1');
  const box = (dict, key) => dict.match(new RegExp(`/${key} \\[([^\\]]*)\\]`))?.[1].split(' ').map(Number);
  return [...text.matchAll(/<< \/Type \/Page \/Parent .*?\/Contents (\d+) 0 R/g)].map((m) => {
    const dict = m[0];
    const at = text.indexOf(`\n${m[1]} 0 obj`);
    const start = text.indexOf('stream\n', at) + 7;
    const end = text.indexOf('\nendstream', start);
    return { media: box(dict, 'MediaBox'), trim: box(dict, 'TrimBox'), bleed: box(dict, 'BleedBox'), ops: inflateSync(bytes.subarray(start, end)).toString('latin1') };
  });
}

const round = (v) => Math.round(v * 1000) / 1000;
/** Whether the bottom-left crop mark starts `offset` points outside the trim corner. */
const markAt = (p, offset) => {
  const [x, y] = p.trim;
  return p.ops.includes(`${round(x - offset)} ${round(y)} m ${round(x - offset - 18)} ${round(y)} l`);
};

const book = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__inkflo.book)));
const type = async (page, name, value) => {
  const field = page.getByRole('spinbutton', { name, exact: true });
  await field.fill(String(value));
  await field.press('Tab');
};

describe('print frame', () => {
  it('sets a crop gap for the book and a different bleed for one page, in one undo step each', async () => {
    const d = await openDesk(browser, server.url, 'print'), page = d.page;
    await page.evaluate(() => { window.__inkflo.addPage(); });
    const first = (await book(page)).pages[0];
    const W = first.widthIn * 72, H = first.heightIn * 72;
    const options = { mode: 'shop', paper: 'letter', marks: true, dpi: 50 };

    // as before this feature: bleed 0.125 in and 0.375 in of room for the marks
    const plain = await pdfPages(page, 'exportPrintPdf', options);
    assert.deepEqual(plain[0].media, [0, 0, round(W + 2 * 36), round(H + 2 * 36)]);
    assert.equal(markAt(plain[0], 9 + 3), true, 'marks start at the bleed plus 3 pt');

    await type(page, 'Crop gap', 0.125);
    assert.equal((await book(page)).print.ditch, 0.125);
    const gapped = await pdfPages(page, 'exportPrintPdf', options);
    assert.deepEqual(gapped[0].media, [0, 0, round(W + 2 * 45), round(H + 2 * 45)]);
    assert.equal(markAt(gapped[0], 9 + 9 + 3), true, 'marks move out by the gap');
    assert.equal(gapped[0].trim[2] - gapped[0].trim[0], W, 'the trim keeps its size');
    assert.equal(gapped[0].bleed[2] - gapped[0].bleed[0], W + 18, 'and so does the bleed');

    await type(page, 'Bleed on this page', 0);
    assert.deepEqual((await d.pageData()).print, { bleed: 0 });
    assert.equal((await book(page)).print.bleed, 0.125, 'the book keeps its bleed');
    const mixed = await pdfPages(page, 'exportPrintPdf', options);
    assert.deepEqual(mixed[0].bleed, mixed[0].trim, 'page 1 has no bleed');
    assert.equal(markAt(mixed[0], 9 + 3), true, 'gap only: 0.125 in plus 3 pt');
    for (const p of mixed.slice(1)) assert.equal(p.bleed[2] - p.bleed[0], W + 18, 'its neighbour and the added blanks keep the book bleed');

    await page.getByRole('button', { name: 'Undo', exact: true }).filter({ visible: true }).click();
    assert.equal((await d.pageData()).print, undefined);
    assert.equal((await book(page)).print.ditch, 0.125, 'one step back leaves the book setting');
    await page.getByRole('button', { name: 'Redo', exact: true }).filter({ visible: true }).click();
    assert.deepEqual((await d.pageData()).print, { bleed: 0 });

    await settle(page);
    await page.reload();
    const field = page.getByRole('spinbutton', { name: 'Bleed on this page', exact: true });
    await field.waitFor();
    assert.equal(await field.inputValue(), '0');
    assert.equal(await page.getByRole('spinbutton', { name: 'Safe area on this page', exact: true }).inputValue(), '0.25', 'unset values show the book');
    await page.getByRole('button', { name: 'Use book setting', exact: true }).click();
    assert.equal((await d.pageData()).print, undefined);
    assert.equal(await field.inputValue(), '0.125');
    assert.equal(await page.getByRole('button', { name: 'Use book setting', exact: true }).isDisabled(), true);

    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('gives the cover wrap the cover pages’ own bleed', async () => {
    const d = await openDesk(browser, server.url, 'print'), page = d.page;
    await page.evaluate(() => { window.__inkflo.addPage(); });
    await page.getByRole('combobox', { name: 'Binding', exact: true }).selectOption('perfect');
    const cover = { spine: 0.25, marks: true, dpi: 50 };

    const [book125] = await pdfPages(page, 'exportCoverPdf', cover);
    assert.equal(book125.bleed[2] - book125.bleed[0], book125.trim[2] - book125.trim[0] + 18);

    await page.evaluate(() => {
      const studio = window.__inkflo;
      for (const p of studio.book.pages) studio.editPage(p, 'Page print settings', ['print'], (x) => { x.print = { bleed: 0 }; });
    });
    const [trimOnly] = await pdfPages(page, 'exportCoverPdf', cover);
    assert.deepEqual(trimOnly.bleed, trimOnly.trim);
    assert.equal(markAt(trimOnly, 3), true);

    assert.deepEqual(d.errors, []);
    await d.context.close();
  });
});
