// Collage cutouts (four shapes, live edge sliders, restore) and the mini-zine sheet in Export.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const axe = async (page) => {
  await page.evaluate(AXE);
  return page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }).then((r) => r.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target}`))));
};

async function withImage(browser, url) {
  const d = await openDesk(browser, url, 'draw');
  const data = await d.page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#d24f2a'; g.fillRect(0, 0, 400, 400); return c.toDataURL().split(',')[1]; });
  await d.page.getByRole('button', { name: 'Actions ▾', exact: true }).click();
  await d.page.getByRole('button', { name: 'Place image', exact: true }).click();
  const place = d.page.getByRole('dialog', { name: 'Place an image', exact: true });
  await place.getByLabel('Image file').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
  await place.getByLabel('Place image in').selectOption({ index: 1 });
  await place.getByRole('button', { name: 'Place image', exact: true }).click();
  await d.page.getByRole('button', { name: 'Replace image', exact: true }).waitFor();
  const image = async () => (await d.pageData()).groups.flatMap((g) => g.layers).find((l) => l.image)?.image;
  const button = (name) => d.page.getByRole('button', { name, exact: true });
  return { ...d, image, button };
}

describe('zine and collage', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  it('cuts with a rectangle, tears the edge, undoes, restores the full image, and keeps Delete image', async () => {
    const d = await withImage(browser, server.url);
    assert.equal(await d.button('Delete image').count(), 1);
    await d.button('Rectangle').click();
    assert.equal(await d.button('Rectangle').getAttribute('aria-pressed'), 'true');
    await d.drag([[540, 420], [640, 500]]);
    const cut = (await d.image()).cutout;
    assert.ok(cut?.length >= 4, 'the piece is cut out');
    const slider = d.page.getByLabel('Torn edge', { exact: true });
    await slider.focus();
    await d.page.keyboard.press('End');
    await d.page.waitForTimeout(150);
    assert.equal((await d.image()).torn, 1);
    assert.deepEqual(await axe(d.page), []);
    if (process.env.SHOT) await d.page.screenshot({ path: `${process.env.SHOT}/collage.png` });
    await d.page.evaluate(() => document.activeElement?.blur());
    await d.page.keyboard.press('Control+z');
    await d.page.waitForTimeout(150);
    assert.ok(!(await d.image()).torn, 'undo takes back the torn edge only');
    assert.deepEqual((await d.image()).cutout, cut);
    await d.button('Restore full image').click();
    assert.equal((await d.image()).cutout, undefined);
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('cuts with single clicks using the polygonal lasso, and Escape cancels a cut', async () => {
    const d = await withImage(browser, server.url);
    await d.button('Polygonal lasso').click();
    assert.equal(await d.button('Close polygon').isDisabled(), true);
    for (const [x, y] of [[540, 420], [640, 420], [590, 510]]) { await d.click(x, y); await d.page.waitForTimeout(350); }
    await d.button('Close polygon').click();
    assert.ok((await d.image()).cutout?.length >= 3);
    const before = (await d.image()).cutout;
    await d.button('Oval').click();
    await d.page.evaluate(() => document.activeElement?.blur());
    await d.page.keyboard.press('Escape');
    assert.equal(await d.button('Cancel cut').count(), 0);
    assert.deepEqual((await d.image()).cutout, before);
    await d.context.close();
  });

  it('shows the mini-zine fold sheet, readable by a screen reader, and makes the PDF', async () => {
    const d = await openDesk(browser, server.url, 'print');
    await d.page.evaluate(() => { for (let i = 0; i < 7; i++) window.__inkflo.addPage(); localStorage.setItem('inkflo:export-mode', 'advanced'); });
    await d.press('Export');
    const dialog = d.page.locator('dialog[open]');
    await dialog.getByText('Mini-zine (one sheet)', { exact: true }).click();
    const cells = dialog.locator('.mini-zine-sheet li');
    assert.equal(await cells.count(), 8);
    const text = (await cells.allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
    assert.equal(text.filter((t) => t.includes('Upside down')).length, 4);
    assert.ok(text.some((t) => t.startsWith('1 · Front')) && text.some((t) => t.startsWith('8 · Back')), text.join(' | '));
    assert.deepEqual(await axe(d.page), []);
    const [file] = await Promise.all([d.page.waitForEvent('download', { timeout: 60000 }), dialog.getByRole('button', { name: 'Download mini-zine PDF' }).click()]);
    assert.match(file.suggestedFilename(), /minizine\.pdf$/);
    if (process.env.SHOT) await d.page.screenshot({ path: `${process.env.SHOT}/zine.png` });
    await d.context.close();
  });
});
