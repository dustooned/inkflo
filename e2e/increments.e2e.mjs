import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

describe('visible numeric increments', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });
  async function editor(d) {
    assert.ok(await d.press('Rulers ▾')); assert.ok(await d.press('Saved setups & construction…'));
    const dialog = d.page.locator('.perspective-dialog');
    await dialog.locator('canvas[data-artwork-ready="true"]').waitFor(); return dialog;
  }
  it('nudges coordinates and opacity live, with decimal precision and boundary states', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 });
    const before = await d.pageData(), dialog = await editor(d);
    const coordinate = dialog.getByLabel('Vanishing point 1 X (in)', { exact: true });
    await coordinate.fill('6.625');
    const image = await dialog.locator('canvas').evaluate((c) => c.toDataURL());
    await dialog.getByRole('button', { name: 'Increase Vanishing point 1 X (in)', exact: true }).click();
    assert.equal(await coordinate.inputValue(), '6.725');
    assert.notEqual(await dialog.locator('canvas').evaluate((c) => c.toDataURL()), image);
    await dialog.getByRole('button', { name: 'Decrease Vanishing point 1 X (in)', exact: true }).click();
    assert.equal(await coordinate.inputValue(), '6.625');
    await dialog.getByRole('button', { name: 'Increase Guide opacity', exact: true }).click();
    assert.equal(await dialog.getByLabel('Guide opacity', { exact: true }).inputValue(), '0.6');
    await dialog.getByLabel('Keep horizon level', { exact: true }).check();
    await dialog.getByRole('button', { name: 'Increase Vanishing point 1 Y (in)', exact: true }).click();
    assert.equal(await dialog.getByLabel('Vanishing point 2 Y (in)', { exact: true }).inputValue(), '4.1');
    await dialog.getByRole('button', { name: 'Increase Vanishing point 2 Y (in)', exact: true }).click();
    assert.equal(await dialog.getByLabel('Vanishing point 1 Y (in)', { exact: true }).inputValue(), '4.2');
    await dialog.getByRole('button', { name: 'Add construction plane', exact: true }).click();
    await dialog.getByRole('button', { name: 'Increase Equal divisions', exact: true }).click();
    assert.equal(await dialog.getByLabel('Equal divisions', { exact: true }).inputValue(), '7');
    await dialog.getByLabel('Equal divisions', { exact: true }).fill('32');
    assert.equal(await dialog.getByRole('button', { name: 'Increase Equal divisions', exact: true }).isDisabled(), true);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await d.pageData(), before); assert.deepEqual(d.errors, []); await d.context.close();
  });
  it('steps brush size through its real commit path and uses it for the next stroke', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1400 });
    const stageBefore = await d.page.locator('.stagearea').boundingBox();
    const size = d.page.getByLabel('Size in pt', { exact: true });
    const before = Number(await size.inputValue());
    await d.page.getByRole('button', { name: 'Increase Size in pt', exact: true }).click();
    const after = Number(await size.inputValue());
    assert.ok(Math.abs(after - before - .05) < .0001);
    await d.drag([[450, 300], [520, 350], [600, 300]]);
    const strokes = (await d.pageData()).groups.flatMap((g) => g.layers).flatMap((l) => l.strokes);
    assert.ok(strokes.length); assert.ok(Math.abs(strokes.at(-1).w * 72 - after) < .0001);
    await d.page.keyboard.press('u'); await d.page.waitForTimeout(200);
    const stageAfter = await d.page.locator('.stagearea').boundingBox();
    assert.ok(Math.abs(stageAfter.y - stageBefore.y) <= 2, 'inline brush controls keep the canvas in place');
    assert.ok(await d.page.getByRole('button', { name: 'Twirl', exact: true }).isVisible(), 'Liquify modes remain accessible beside the steppers');
    assert.deepEqual(d.errors, []); await d.context.close();
  });
  it('increments staging percentages in one undo step and stops at 100', async () => {
    const d = await openDesk(browser, server.url, 'layout', { width: 1800 });
    await d.page.locator('.rhythm-seg').first().click(); await d.page.getByText('Staging and acting', { exact: true }).click();
    await d.page.getByLabel('Focal entry marker', { exact: true }).check();
    await d.page.getByRole('button', { name: 'Increase entry x percent', exact: true }).click();
    assert.equal((await d.pageData()).beats[0].staging.entry.x, .51);
    await d.page.evaluate(() => window.__inkflo.undo());
    assert.equal((await d.pageData()).beats[0].staging.entry.x, .5);
    const input = d.page.getByLabel('entry x percent', { exact: true });
    await input.fill('100'); await input.press('Tab');
    assert.equal(await d.page.getByRole('button', { name: 'Increase entry x percent', exact: true }).isDisabled(), true);
    assert.deepEqual(d.errors, []); await d.context.close();
  });
  it('keeps increment buttons touch-sized inside the narrow live preview settings', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800, touch: true });
    const dialog = await editor(d); await d.page.setViewportSize({ width: 390, height: 844 });
    const plus = dialog.getByRole('button', { name: 'Increase Vanishing point 1 X (in)', exact: true });
    await plus.scrollIntoViewIfNeeded(); await plus.click();
    const r = await plus.boundingBox(); assert.ok(r.width >= 44 && r.height >= 44);
    const fits = await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 2);
    assert.ok(fits); assert.ok(await dialog.locator('canvas').isVisible());
    await d.page.screenshot({ path: '.qa-output/feature-qa/increments-phone.png' });
    assert.deepEqual(d.errors, []); await d.context.close();
  });
});
