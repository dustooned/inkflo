// Import pages: real PNG, layered PSD and PDF files go through the dialog into a book, then survive
// undo, redo and a reload with their pixels intact.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { after, before, describe, it } from 'node:test';
import { writePsdBuffer } from 'ag-psd';
import { chromium, openDesk, settle, startServer } from './harness.mjs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, [r, g, b]) {
  const chunk = (type, data) => { const out = Buffer.alloc(data.length + 12); out.writeUInt32BE(data.length); out.write(type, 4); data.copy(out, 8); out.writeUInt32BE(crc(out.subarray(4, -4)), out.length - 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 6], 8);
  const rows = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rows.set([r, g, b, 255], y * (w * 4 + 1) + 1 + x * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
const pixels = (w, h, rgba) => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < data.length; i += 4) data.set(rgba, i); return { width: w, height: h, data }; };
function pdf(pages) {
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}]/Count ${pages.length}>>`];
  for (const [i, colour] of pages.entries()) {
    const body = `${colour} rg 0 0 288 432 re f`;
    objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 288 432]/Contents ${4 + i * 2} 0 R>>`, `<</Length ${body.length}>>\nstream\n${body}\nendstream`);
  }
  let out = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const pos = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return pos; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** Centre pixel of an imported layer, read back from the stored bitmap. */
const centre = (page, n, name) => page.evaluate(async ([n, name]) => {
  const s = window.__inkflo, p = s.book.pages[n], art = s.ensureArt(p);
  await s.residency.pin(art);
  try {
    const l = p.groups.flatMap((g) => g.layers).find((x) => x.image && (!name || x.name === name));
    const c = art.planes[l.id];
    return [...c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data];
  } finally { s.residency.unpin(art); }
}, [n, name]);

describe('import pages', () => {
  let server, browser, dir, files;
  before(async () => {
    server = await startServer();
    browser = await chromium.launch();
    dir = await mkdtemp(join(tmpdir(), 'inkflo-import-'));
    files = { png: join(dir, 'red.png'), psd: join(dir, 'layers.psd'), pdf: join(dir, 'Night Train.pdf'), eps: join(dir, 'old.eps') };
    await writeFile(files.png, png(300, 450, [255, 0, 0]));
    await writeFile(files.psd, Buffer.from(writePsdBuffer({
      width: 200, height: 300, imageData: pixels(200, 300, [0, 0, 255, 255]),
      children: [
        { name: 'Paper', left: 0, top: 0, imageData: pixels(200, 300, [255, 255, 255, 255]) },
        { name: 'Colour', children: [{ name: 'Flat', left: 50, top: 75, imageData: pixels(100, 150, [0, 0, 255, 255]) }] },
      ],
    }, { generateThumbnail: false })));
    await writeFile(files.pdf, pdf(['0 0 1', '0 0.6 0']));
    await writeFile(files.eps, '%!PS');
  });
  after(async () => { await browser?.close(); server?.stop(); if (dir) await rm(dir, { recursive: true, force: true }); });

  it('adds a PNG and a layered PSD to a book in one undo step, and they reload', async () => {
    const d = await openDesk(browser, server.url, 'script');
    await d.page.goto(`${server.url}#book/${d.ids[0]}`);
    await d.page.getByRole('button', { name: 'Import pages', exact: true }).click();
    const dialog = d.page.locator('dialog.page-import-dialog');
    await dialog.getByLabel('Files to import').setInputFiles([files.eps]);
    await dialog.getByRole('button', { name: 'Read files' }).click();
    await dialog.getByText(/PostScript\/EPS is not supported/).waitFor();
    await dialog.getByLabel('Files to import').setInputFiles([files.png, files.psd]);
    await dialog.getByRole('button', { name: 'Read files' }).click();
    await dialog.getByText('2 pages to import.').waitFor();
    await dialog.getByText(/PSD · 1 page · layered/).waitFor();
    await dialog.locator('.page-import-preview canvas').waitFor();
    await dialog.getByRole('button', { name: 'Import pages', exact: true }).click();
    await d.page.waitForURL(/\/draw$/);
    const book = () => d.page.evaluate(() => window.__inkflo.book.pages.map((p) => ({ w: p.widthIn, layers: p.groups.flatMap((g) => g.layers).filter((l) => l.image).map((l) => l.name) })));
    const pages = await book();
    assert.equal(pages.length, 3);
    assert.deepEqual(pages[1].layers, ['red']);
    assert.deepEqual(pages[2].layers.sort(), ['Flat', 'Paper']);
    assert.ok(Math.abs(pages[1].w - 6.625) < 1e-6, 'fitted to the book page');
    assert.deepEqual(await centre(d.page, 1), [255, 0, 0, 255]);
    assert.deepEqual(await centre(d.page, 2, 'Flat'), [0, 0, 255, 255]);
    await d.page.evaluate(() => window.__inkflo.undo());
    assert.equal((await book()).length, 1, 'one undo removes the whole import');
    await d.page.evaluate(() => window.__inkflo.redo());
    assert.equal((await book()).length, 3);
    await settle(d.page);
    await d.page.reload();
    await d.page.waitForFunction(() => window.__inkflo?.book?.pages.length === 3);
    assert.deepEqual(await centre(d.page, 1), [255, 0, 0, 255], 'pixels survive a reload');
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('makes a new book from chosen PDF pages at their own size', async () => {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(server.url);
    await page.getByRole('button', { name: 'From PDF/PSD' }).click();
    const dialog = page.locator('dialog.page-import-dialog');
    await dialog.getByLabel('Files to import').setInputFiles([files.pdf]);
    await dialog.getByRole('button', { name: 'Read files' }).click();
    const pick = dialog.getByLabel('Pages to import from Night Train.pdf');
    assert.equal(await pick.inputValue(), '1-2');
    await pick.fill('3');
    await dialog.getByText('Choose page numbers from 1 to 2', { exact: false }).waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Create book' }).isDisabled(), true);
    await pick.fill('2');
    await dialog.getByLabel('Resolution').selectOption('150');
    assert.equal(await dialog.getByLabel('Book title').inputValue(), 'Night Train');
    await dialog.getByRole('button', { name: 'Create book' }).click();
    await page.waitForURL(/#book\//);
    await page.waitForFunction(() => window.__inkflo?.book);
    const info = await page.evaluate(() => { const b = window.__inkflo.book; return { title: b.title, dpi: b.dpi, pages: b.pages.map((p) => [p.widthIn, p.heightIn]) }; });
    assert.deepEqual(info, { title: 'Night Train', dpi: 150, pages: [[4, 6]] });
    const [r, g, b] = await centre(page, 0);
    assert.ok(r < 10 && g > 140 && b < 10, `page 2 is the green one (${r},${g},${b})`);
    assert.deepEqual(errors, []);
    await context.close();
  });
});
