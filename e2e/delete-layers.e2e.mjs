import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

const layers = async d => (await d.pageData()).groups.flatMap(g => g.layers);
const pixels = (page, id) => page.evaluate(id => {
  const s = window.__inkflo, a = s.ensureArt(s.book.pages[0]);
  return a.planes[id]?.toDataURL();
}, id);
async function confirm(page, title) {
  await page.getByRole('dialog', { name: title, exact: true }).getByRole('button', { name: 'Delete', exact: true }).click();
}
async function saveReload(page) {
  await page.evaluate(async () => { await window.__inkflo.saver.flush(); await window.__inkflo.saver.idle(); });
  await page.reload();
  await page.waitForSelector('canvas.view');
  await page.waitForTimeout(400);
}
async function image(browser, url) {
  const d = await openDesk(browser, url, 'draw'), page = d.page;
  await page.getByRole('button', { name: 'Actions ▾', exact: true }).click();
  await page.getByRole('button', { name: 'Place image', exact: true }).click();
  const bytes = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 100; c.height = 60;
    const g = c.getContext('2d'); g.fillStyle = '#0044ff'; g.fillRect(20, 10, 60, 40); return c.toDataURL().split(',')[1]; });
  const dialog = page.getByRole('dialog', { name: 'Place an image', exact: true });
  await dialog.getByLabel('Image file').setInputFiles({ name: 'Panel art.png', mimeType: 'image/png', buffer: Buffer.from(bytes, 'base64') });
  await dialog.getByRole('button', { name: 'Place image', exact: true }).click();
  await page.getByRole('button', { name: 'Delete image', exact: true }).waitFor();
  return d;
}
describe('delete layers and placed images', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  it('offers image deletion and keyboard Delete, preserving pixels for undo and deletion after saved reload', async () => {
    const d = await image(browser, server.url), page = d.page;
    const original = await layers(d), id = original.find(l => l.image).id, bitmap = await pixels(page, id);
    // Editing credit consumes Backspace normally; it must not delete the artwork.
    await page.getByLabel('Image credit', { exact: true }).fill('AB');
    await page.getByLabel('Image credit', { exact: true }).press('Backspace');
    assert.equal(await page.getByLabel('Image credit', { exact: true }).inputValue(), 'A');
    assert.equal(await page.getByRole('dialog').count(), 0);
    await page.getByLabel('Image credit', { exact: true }).fill('');
    await page.getByLabel('Image credit', { exact: true }).press('Tab');
    await page.getByRole('button', { name: 'Delete image', exact: true }).click();
    await page.getByRole('dialog', { name: 'Delete image?', exact: true }).getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await layers(d), original);
    await page.keyboard.press('Delete');
    await confirm(page, 'Delete image?');
    assert.ok(!(await layers(d)).some(l => l.id === id));
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.deepEqual(await layers(d), original);
    assert.equal(await pixels(page, id), bitmap);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    assert.ok(!(await layers(d)).some(l => l.id === id));
    await saveReload(page);
    assert.ok(!(await layers(d)).some(l => l.id === id));
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('deletes a selected layer with Backspace from the layer panel, supports row deletion and one-step undo/redo', async () => {
    const d = await openDesk(browser, server.url, 'draw'), page = d.page;
    await d.drag([[450, 300], [580, 340]]);
    const original = await layers(d), id = original[0].id, bitmap = await pixels(page, id);
    const inspector = page.getByRole('complementary', { name: 'Inspector' });
    await inspector.locator('.layer-select').first().click();
    // Keep focus in the layer panel: these keys used to be swallowed by the desk shell.
    await inspector.getByRole('button', { name: 'Hide Ink', exact: true }).focus();
    await page.keyboard.press('Backspace');
    await confirm(page, 'Delete layer?');
    assert.equal((await layers(d)).length, 0);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.deepEqual(await layers(d), original);
    assert.equal(await pixels(page, id), bitmap);
    await inspector.locator('.layer-select').first().click();
    await page.locator('.ctx-name').click();
    await page.keyboard.press('Delete');
    await page.getByRole('dialog', { name: 'Delete layer?', exact: true }).getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await layers(d), original, 'cancel from the canvas shortcut preserves the layer');
    await inspector.screenshot({ path: 'node_modules/.cache/delete-layer-inspector.png' });
    await inspector.getByRole('button', { name: 'Delete Ink', exact: true }).click();
    await confirm(page, 'Delete layer?');
    assert.equal((await layers(d)).length, 0);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.deepEqual(await layers(d), original);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await saveReload(page);
    assert.equal((await layers(d)).length, 0);
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('protects locked layers/groups and rechecks the target after confirmation', async () => {
    const d = await image(browser, server.url), page = d.page;
    const initial = await layers(d), id = initial[0].id;
    const setLock = async (group, locked) => page.evaluate(([id, group, locked]) => {
      const s = window.__inkflo, p = s.book.pages[0], g = p.groups.find(g => g.layers.some(l => l.id === id));
      s.editPage(p, 'Test lock', ['groups'], () => { if (group) g.locked = locked; else g.layers.find(l => l.id === id).locked = locked; });
    }, [id, group, locked]);
    for (const group of [false, true]) {
      await setLock(group, true);
      await page.keyboard.press('Delete');
      assert.equal(await page.getByRole('dialog').count(), 0);
      assert.ok((await layers(d)).some(l => l.id === id));
      await setLock(group, false);
    }
    await page.getByRole('button', { name: 'Delete image', exact: true }).click();
    await setLock(true, true);
    await confirm(page, 'Delete image?');
    assert.ok((await layers(d)).some(l => l.id === id), 'a newly locked target is not removed');
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('exposes a touch delete action for placed artwork in Simple Layers', async () => {
    const d = await image(browser, server.url), page = d.page;
    const original = await layers(d), id = original[0].id, bitmap = await pixels(page, id);
    await page.evaluate(async () => { const { setPrefs } = await import('/src/ui/prefs.ts'); setPrefs({ layout: 'simple' }); });
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.locator('.canvas-controls .layer-trigger').click();
    const panel = page.getByRole('dialog', { name: 'Layers', exact: true });
    await page.screenshot({ path: 'node_modules/.cache/delete-image-simple.png' });
    await panel.getByRole('button', { name: 'Delete image', exact: true }).click();
    await confirm(page, 'Delete image?');
    assert.equal((await layers(d)).length, 0);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.deepEqual(await layers(d), original);
    assert.equal(await pixels(page, id), bitmap);
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });
});
