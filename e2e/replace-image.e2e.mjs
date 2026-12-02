import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

// Real transparent PNGs, decoded through the same file inputs a student uses.
async function png(page, width, height, colour) {
  const data = await page.evaluate(([w, h, colour]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.fillStyle = colour; g.fillRect(w / 4, h / 4, w / 2, h / 2);
    return c.toDataURL().split(',')[1];
  }, [width, height, colour]);
  return { name: 'revision.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}
const state = (page) => page.evaluate(() => {
  const s = window.__inkflo, p = s.book.pages[0], a = s.ensureArt(p);
  const l = p.groups.flatMap(g => g.layers).find(l => l.image);
  const c = a.planes[l.id], g = c.getContext('2d');
  return { groups: structuredClone(p.groups), texts: structuredClone(p.texts), image: structuredClone(l.image),
    size: a.planeSizes[l.id], centre: [...g.getImageData(c.width / 2, c.height / 2, 1, 1).data],
    corner: [...g.getImageData(0, 0, 1, 1).data] };
});
async function setup(browser, url) {
  const d = await openDesk(browser, url, 'draw');
  await d.page.getByRole('button', { name: 'Actions ▾', exact: true }).click();
  await d.page.getByRole('button', { name: 'Place image', exact: true }).click();
  const place = d.page.getByRole('dialog', { name: 'Place an image', exact: true });
  await place.getByLabel('Image file').setInputFiles(await png(d.page, 120, 80, '#ff0000'));
  await place.getByLabel('Place image in').selectOption({ index: 1 });
  await place.getByRole('button', { name: 'Place image', exact: true }).click();
  await d.page.getByRole('button', { name: 'Replace image', exact: true }).waitFor();
  return d;
}
async function choose(page, file) {
  await page.getByRole('button', { name: 'Replace image', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Replace image', exact: true });
  await dialog.getByLabel('Replacement image file').setInputFiles(file);
  await dialog.getByText(/Review the page before replacing/).waitFor();
  return dialog;
}
describe('Replace image', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  it('previews a transparent PNG, preserves placement and identity, and restores pixels and metadata with undo, redo and reload', async () => {
    const d = await setup(browser, server.url), page = d.page;
    await page.getByLabel('Centre X (in)', { exact: true }).fill('2.8');
    await page.getByLabel('Centre X (in)', { exact: true }).press('Tab');
    await page.getByLabel('Width (in)', { exact: true }).fill('4.2');
    await page.getByLabel('Width (in)', { exact: true }).press('Tab');
    await page.getByLabel('Rotation (°)', { exact: true }).fill('23');
    await page.getByLabel('Rotation (°)', { exact: true }).press('Tab');
    await page.getByLabel('Image credit', { exact: true }).fill('Student artwork');
    await page.getByLabel('Image credit', { exact: true }).press('Tab');
    // A panel mask and a collage crop exercise the shared page renderer and stored metadata.
    await page.evaluate(async () => {
      const { newLayer } = await import('/src/doc/model.ts');
      const { DEFAULT_TYPE } = await import('/src/render/typeset.ts');
      const s = window.__inkflo, p = s.book.pages[0];
      const g = p.groups.find(g => g.layers.some(l => l.image));
      const l = g.layers.find(l => l.image);
      s.editPage(p, 'Prepare panel crop and caption', ['groups', 'texts'], () => {
        l.image.cutout = [{ x: -.4, y: -.4 }, { x: .4, y: -.4 }, { x: .4, y: .4 }, { x: -.4, y: .4 }];
        g.layers.unshift(newLayer('ink'));
        p.texts = [{ ...DEFAULT_TYPE, id: 'caption-above', x: 1, y: 1, w: 4, h: 1, text: 'The revision stays below this caption.' }];
      });
    });
    const original = await state(page);
    const dialog = await choose(page, await png(page, 240, 160, '#0000ff'));
    assert.equal(await dialog.getByLabel('Replacement sizing').isVisible(), false);
    assert.deepEqual(await state(page), original, 'preview leaves live artwork intact');
    assert.ok(await dialog.locator('canvas').evaluate(c => c.width > 0 && c.height > 0));
    assert.ok(await dialog.locator('canvas').evaluate(c => {
      const pixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 2] > 200 && pixels[i] < 30) return true;
      return false;
    }), 'the preview renders the new blue artwork within the page');
    await dialog.locator('canvas').screenshot({ path: 'node_modules/.cache/replace-image-preview.png' });
    await dialog.getByRole('button', { name: 'Replace image', exact: true }).click();
    const replaced = await state(page);
    assert.deepEqual(replaced.centre, [0, 0, 255, 255]);
    assert.deepEqual(replaced.corner, [0, 0, 0, 0]);
    const expected = structuredClone(original);
    for (const g of expected.groups) for (const l of g.layers) if (l.image) { l.image.pixelWidth = 240; l.image.pixelHeight = 160; }
    expected.image.pixelWidth = 240; expected.image.pixelHeight = 160;
    expected.size = { width: 240, height: 160 }; expected.centre = [0, 0, 255, 255];
    assert.deepEqual(replaced, expected, 'only pixels and source dimensions change');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.deepEqual(await state(page), original);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    assert.deepEqual(await state(page), replaced);
    await page.evaluate(async () => { await window.__inkflo.saver.flush(); await window.__inkflo.saver.idle(); });
    await page.reload();
    await page.waitForFunction(() => {
      const s = window.__inkflo, p = s?.book?.pages[0];
      const l = p?.groups.flatMap(g => g.layers).find(l => l.image);
      return l && s.art.get(p.id)?.planes[l.id]?.width > 0;
    });
    assert.deepEqual(await state(page), replaced);
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('previews Fit and Fill; Cancel, Escape, an empty picker and corrupt files preserve the existing artwork', async () => {
    const d = await setup(browser, server.url), page = d.page;
    const original = await state(page);
    const dialog = await choose(page, await png(page, 80, 160, '#00ff00'));
    assert.equal(await dialog.getByLabel('Replacement sizing').isVisible(), true);
    const fitted = await dialog.locator('canvas').evaluate(c => c.toDataURL());
    await dialog.getByLabel('Replacement sizing').selectOption('fill');
    assert.notEqual(await dialog.locator('canvas').evaluate(c => c.toDataURL()), fitted);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await state(page), original);
    await page.getByRole('button', { name: 'Replace image', exact: true }).click();
    await page.getByRole('dialog', { name: 'Replace image', exact: true }).getByLabel('Replacement image file').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('bad PNG') });
    await page.getByText(/could not be decoded/).waitFor();
    assert.equal(await page.getByRole('dialog', { name: 'Replace image', exact: true }).getByRole('button', { name: 'Replace image', exact: true }).isDisabled(), true);
    assert.deepEqual(await state(page), original);
    await page.keyboard.press('Escape');
    const fillDialog = await choose(page, await png(page, 80, 160, '#00ff00'));
    await fillDialog.getByLabel('Replacement image file').setInputFiles([]);
    assert.equal(await fillDialog.getByRole('button', { name: 'Replace image', exact: true }).isDisabled(), true);
    assert.deepEqual(await state(page), original);
    await fillDialog.getByLabel('Replacement image file').setInputFiles(await png(page, 80, 160, '#00ff00'));
    await fillDialog.getByText(/Review the page before replacing/).waitFor();
    await fillDialog.getByLabel('Replacement sizing').selectOption('fill');
    await fillDialog.getByRole('button', { name: 'Replace image', exact: true }).click();
    const filled = await state(page);
    assert.equal(filled.image.width, original.image.width);
    assert.ok(filled.image.height > original.image.height);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.deepEqual(await state(page), original);
    const fitDialog = await choose(page, await png(page, 80, 160, '#00ff00'));
    await fitDialog.getByRole('button', { name: 'Replace image', exact: true }).click();
    const fit = await state(page);
    assert.equal(fit.image.height, original.image.height);
    assert.ok(fit.image.width < original.image.width);
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });
});
