import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { mkdir } from 'node:fs/promises';
import { chromium, openDesk, startServer } from './harness.mjs';

describe('live perspective interaction', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); await mkdir('.qa-output/feature-qa', { recursive: true }); });
  after(async () => { await browser?.close(); server?.stop(); });
  async function editor(d) {
    assert.ok(await d.press('Rulers ▾')); assert.ok(await d.press('Saved setups & construction…'));
    const dialog = d.page.locator('.perspective-dialog');
    await dialog.locator('canvas[data-artwork-ready="true"]').waitFor();
    return dialog;
  }
  const pixels = (dialog) => dialog.locator('canvas').evaluate((c) => c.toDataURL());
  async function drag(page, from, to) {
    await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 8 }); await page.mouse.up();
  }
  it('previews numeric settings on the real art before blur, and Cancel keeps the page unchanged', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 });
    await d.drag([[450, 300], [520, 350], [600, 300]]);
    const before = await d.pageData(), dialog = await editor(d);
    const original = await pixels(dialog);
    await dialog.getByLabel('Vanishing point 1 Y (in)', { exact: true }).fill('2');
    assert.notEqual(await pixels(dialog), original, 'input changes the live guide before Apply');
    assert.deepEqual(await d.pageData(), before, 'live input does not mutate the document');
    await dialog.getByLabel('Show guides', { exact: true }).uncheck();
    const art = await pixels(dialog);
    await dialog.getByLabel('Show artwork', { exact: true }).uncheck();
    assert.notEqual(await pixels(dialog), art, 'preview includes actual drawn artwork');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await d.pageData(), before); assert.deepEqual(d.errors, []); await d.context.close();
  });
  it('drags a VP live, pans with Hand, and keeps preview navigation out of the setup', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 });
    const before = await d.pageData(), dialog = await editor(d);
    // Put a VP inside the page and use Fit page to make a simple, known interaction fixture.
    await dialog.getByLabel('Vanishing point 1 X (in)', { exact: true }).fill('2');
    await dialog.getByLabel('Vanishing point 1 Y (in)', { exact: true }).fill('2');
    await dialog.getByRole('button', { name: 'Fit page', exact: true }).click();
    const p = await d.pageData(), box = await dialog.locator('canvas').boundingBox();
    const scale = Math.min(700 / p.widthIn, 520 / p.heightIn);
    const from = { x: box.x + ((800 - p.widthIn * scale) / 2 + 2 * scale) * box.width / 800, y: box.y + ((620 - p.heightIn * scale) / 2 + 2 * scale) * box.height / 620 };
    await drag(d.page, from, { x: from.x + 35, y: from.y + 20 });
    const x = Number(await dialog.getByLabel('Vanishing point 1 X (in)', { exact: true }).inputValue());
    assert.ok(x > 2.2, 'dragging the handle updates the numeric setting');
    await dialog.getByRole('button', { name: 'Hand', exact: true }).click();
    const image = await pixels(dialog);
    await drag(d.page, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, { x: box.x + box.width / 2 + 45, y: box.y + box.height / 2 + 20 });
    assert.notEqual(await pixels(dialog), image, 'Hand pans the preview');
    assert.equal(Number(await dialog.getByLabel('Vanishing point 1 X (in)', { exact: true }).inputValue()), x, 'panning does not move the VP in page coordinates');
    await dialog.getByRole('button', { name: 'Fit handles', exact: true }).click();
    await dialog.getByRole('button', { name: 'Adjust perspective', exact: true }).click();
    await dialog.getByRole('button', { name: 'Add construction plane', exact: true }).click();
    await d.page.screenshot({ path: '.qa-output/feature-qa/perspective-live-desktop.png' });
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await d.pageData(), before); assert.deepEqual(d.errors, []); await d.context.close();
  });
  it('adjusts the horizon on the real canvas in one undo step without painting', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 });
    await d.page.evaluate(async () => {
      const { DEFAULT_RULER } = await import('/src/draw/assist.ts');
      const s = window.__inkflo, p = s.book.pages[0];
      s.editPage(p, 'Perspective fixture', ['perspective'], (p) => { p.perspective = { ruler: { ...structuredClone(DEFAULT_RULER), kind: 'perspective', vps: [{ x: .1, y: .4 }, { x: .9, y: .4 }] } }; });
    });
    const before = await d.pageData();
    await d.page.getByRole('button', { name: 'Adjust perspective', exact: true }).click();
    assert.equal(await d.page.getByRole('button', { name: 'Adjust perspective', exact: true }).getAttribute('aria-pressed'), 'true');
    const from = await d.page.evaluate(async () => {
      const { canvasGeometry, HOME_VIEW } = await import('/src/ui/canvasview.ts');
      const p = window.__inkflo.book.pages[0], r = document.querySelector('.stagearea').getBoundingClientRect();
      const g = canvasGeometry(r, { width: p.widthIn, height: p.heightIn }, HOME_VIEW), at = g.toStage({ x: .15 * p.widthIn, y: .4 * p.heightIn });
      return { x: r.x + at.x, y: r.y + at.y };
    });
    await drag(d.page, from, { x: from.x, y: from.y + 35 });
    const after = await d.pageData();
    assert.ok(after.perspective.ruler.vps[0].y > before.perspective.ruler.vps[0].y);
    assert.equal(after.perspective.ruler.vps[0].y, after.perspective.ruler.vps[1].y);
    assert.deepEqual(after.groups, before.groups, 'adjustment does not paint');
    await d.page.evaluate(() => window.__inkflo.undo());
    assert.deepEqual((await d.pageData()).perspective, before.perspective);
    await d.page.keyboard.press('Escape');
    assert.equal(await d.page.getByRole('button', { name: 'Adjust perspective', exact: true }).getAttribute('aria-pressed'), 'false');
    await d.page.getByRole('button', { name: 'Show perspective guides', exact: true }).click();
    assert.equal(await d.page.getByRole('button', { name: 'Show perspective guides', exact: true }).getAttribute('aria-pressed'), 'false');
    assert.deepEqual((await d.pageData()).perspective, before.perspective, 'hiding guides preserves setup');
    assert.deepEqual(d.errors, []); await d.context.close();
  });
  it('keeps the preview and touch controls visible on a narrow screen', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800, touch: true });
    const dialog = await editor(d);
    await d.page.setViewportSize({ width: 390, height: 844 });
    await dialog.getByRole('button', { name: 'Hand', exact: true }).click();
    const input = dialog.getByLabel('Vanishing point 1 X (in)', { exact: true });
    await input.scrollIntoViewIfNeeded();
    await input.fill('1');
    await d.page.screenshot({ path: '.qa-output/feature-qa/perspective-live-phone.png' });
    const geometry = await dialog.locator('canvas').evaluate((c) => { const r = c.getBoundingClientRect(); return { fits: r.left >= 0 && r.right <= innerWidth, ratio: r.width / r.height, expected: c.width / c.height }; });
    assert.ok(geometry.fits); assert.ok(Math.abs(geometry.ratio - geometry.expected) < .01, 'touch coordinates match the visible preview');
    assert.equal(await dialog.locator('canvas').isVisible(), true, 'preview stays visible while editing lower settings');
    assert.deepEqual(d.errors, []); await d.context.close();
  });
  it('previews assist strength on a temporary trial stroke without adding art', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 });
    const before = await d.pageData(), dialog = await editor(d);
    await dialog.getByRole('button', { name: 'Fit page', exact: true }).click();
    await dialog.getByRole('button', { name: 'Try assist', exact: true }).click();
    const box = await dialog.locator('canvas').boundingBox();
    const start = { x: box.x + box.width * .45, y: box.y + box.height * .4 };
    const image = await pixels(dialog);
    await d.page.mouse.move(start.x, start.y); await d.page.mouse.down();
    await d.page.mouse.move(start.x + 40, start.y - 20, { steps: 8 }); await d.page.mouse.move(start.x + 80, start.y + 35, { steps: 8 }); await d.page.mouse.up();
    assert.notEqual(await pixels(dialog), image);
    const snapped = await pixels(dialog);
    await dialog.getByLabel('Assist strength', { exact: true }).fill('0.3');
    assert.notEqual(await pixels(dialog), snapped, 'strength changes the visible trial stroke');
    assert.deepEqual(await d.pageData(), before);
    await dialog.getByRole('button', { name: 'Clear trial', exact: true }).click();
    assert.deepEqual(await d.pageData(), before); assert.deepEqual(d.errors, []); await d.context.close();
  });
});
