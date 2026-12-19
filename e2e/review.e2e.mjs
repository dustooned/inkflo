import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { mkdir } from 'node:fs/promises';
import { chromium, openDesk, settle, startServer } from './harness.mjs';

describe('book-informed review and perspective tools', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); await mkdir('.qa-output/feature-qa', { recursive: true }); });
  after(async () => { await browser?.close(); server?.stop(); });
  const openReview = async (d) => {
    if (await d.page.getByRole('button', { name: 'Comic review', exact: true }).isVisible()) await d.page.getByRole('button', { name: 'Comic review', exact: true }).click();
    else { assert.ok(await d.press('View ▾')); await d.page.getByRole('menuitem', { name: 'Comic review', exact: true }).click(); }
    await d.page.waitForSelector('[aria-label="View"]');
    await d.page.waitForFunction(() => document.querySelector('.review-viewport')?.getAttribute('aria-busy') === 'false');
  };
  const ready = (d) => d.page.waitForFunction(() => document.querySelector('.review-viewport')?.getAttribute('aria-busy') === 'false');
  it('renders every review mode without changing the page or leaking runtime errors', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 });
    await d.drag([[450, 300], [520, 350], [600, 300]]);
    const before = await d.pageData();
    await openReview(d);
    const aspect = await d.page.locator('.review-viewport canvas').first().evaluate((c) => { const r = c.getBoundingClientRect(); return [r.width / r.height, c.width / c.height]; });
    assert.ok(Math.abs(aspect[0] - aspect[1]) < .01, 'review shows the whole page at its original aspect ratio');
    await d.page.getByLabel('Values', { exact: true }).selectOption('two'); await ready(d);
    const pixel = await d.page.locator('.review-viewport canvas').first().evaluate((c) => Array.from(c.getContext('2d').getImageData(0, 0, 1, 1).data));
    assert.ok(pixel[0] === 0 || pixel[0] === 255);
    await d.page.getByLabel('Values', { exact: true }).selectOption('three'); await ready(d);
    await d.page.getByLabel('Squint blur', { exact: true }).fill('2');
    await d.page.getByLabel('Hide dialogue', { exact: true }).check();
    await d.page.getByLabel('Mirror', { exact: true }).check();
    await d.page.getByRole('button', { name: 'Pin comparison', exact: true }).click(); await ready(d);
    assert.equal(await d.page.locator('.review-pinned').count(), 1);
    await d.page.getByRole('button', { name: 'Clear comparison', exact: true }).click();
    for (const mode of ['spread', 'phone', 'panel', 'dialogue', 'contact', 'page']) {
      await d.page.getByLabel('View', { exact: true }).selectOption(mode); await ready(d);
      assert.ok(await d.page.locator('.review-viewport canvas').count());
    }
    await d.page.screenshot({ path: '.qa-output/feature-qa/review-desktop.png' });
    await d.page.getByRole('button', { name: 'Close', exact: true }).click();
    assert.deepEqual(await d.pageData(), before);
    assert.deepEqual(d.errors, []); await d.context.close();
  });
  it('saves named three-point construction setups, supports undo and survives reload', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 });
    assert.ok(await d.press('Rulers ▾'));
    assert.ok(await d.press('Saved setups & construction…'));
    await d.page.getByLabel('Perspective points', { exact: true }).selectOption('3');
    await d.page.getByRole('button', { name: 'Add construction plane', exact: true }).click();
    await d.page.getByLabel('Project circle onto plane', { exact: true }).check();
    await d.page.getByLabel('Diagonal measuring point', { exact: true }).check();
    await d.page.getByLabel('Perspective name', { exact: true }).fill('Street low angle');
    await d.page.getByRole('button', { name: 'Save named setup', exact: true }).click();
    await d.page.screenshot({ path: '.qa-output/feature-qa/perspective-desktop.png' });
    await d.page.getByRole('button', { name: 'Apply setup', exact: true }).click();
    const setup = (await d.pageData()).perspective;
    assert.equal(setup.ruler.vps.length, 3); assert.equal(setup.ruler.vertical, false); assert.equal(setup.circle, true);
    assert.equal(setup.measure, true);
    await d.page.evaluate(() => window.__inkflo.undo());
    assert.equal((await d.pageData()).perspective, undefined);
    await d.page.evaluate(() => window.__inkflo.redo());
    assert.deepEqual((await d.pageData()).perspective, setup);
    await settle(d.page); await d.page.reload(); await d.page.waitForTimeout(1500);
    assert.deepEqual((await d.pageData()).perspective, setup);
    const library = await d.page.evaluate(() => window.__inkflo.book.perspectivePresets);
    assert.equal(library[0].name, 'Street low angle');
    // A page copy can change without rewriting the named setup.
    await d.page.evaluate(() => { const s = window.__inkflo, p = s.book.pages[0]; s.editPage(p, 'Test independent copy', ['perspective'], (p) => { p.perspective.ruler.vps[0].x += 1; }); });
    assert.notDeepEqual((await d.pageData()).perspective, library[0].setup);
    assert.deepEqual(d.errors, []); await d.context.close();
  });
  it('rehearses dialogue in script order and hides future panels', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 });
    await d.page.evaluate(async () => {
      const { newLetter } = await import('/src/geom/lettering.ts');
      const { presetCuts } = await import('/src/geom/carve.ts');
      const s = window.__inkflo, b = s.book, p = b.pages[0];
      s.editPage(p, 'Review fixture', ['beats', 'balloons', 'cuts'], (p) => {
        p.cuts = presetCuts(p, 'rows2');
        p.beats = [{ id: 'one', desc: '', lines: ['A: First', 'B: Second'] }];
        const first = newLetter(b, { x: 200, y: 120 }, 'speech', { beat: p.beats[0], index: 0 });
        const second = newLetter(b, { x: 100, y: 120 }, 'speech', { beat: p.beats[0], index: 1 });
        p.balloons = [second, first];
      });
    });
    await openReview(d);
    await d.page.getByLabel('View', { exact: true }).selectOption('dialogue'); await ready(d);
    assert.match(await d.page.locator('[role="status"]').last().textContent(), /0 of 2 balloons/);
    await d.page.getByRole('button', { name: 'Next', exact: true }).click(); await ready(d);
    assert.match(await d.page.locator('.review-dialog [role="status"]').textContent(), /1 of 2 balloons/);
    await d.page.getByLabel('View', { exact: true }).selectOption('panel'); await ready(d);
    const bottomAlpha = await d.page.locator('.review-viewport canvas').first().evaluate((c) => c.getContext('2d').getImageData(2, c.height - 2, 1, 1).data[3]);
    assert.equal(bottomAlpha, 0);
    assert.deepEqual(d.errors, []); await d.context.close();
  });
  it('keeps review controls usable at a phone width', async () => {
    const d = await openDesk(browser, server.url, 'layout', { width: 1100, touch: true });
    await openReview(d);
    await d.page.setViewportSize({ width: 390, height: 844 });
    await d.page.getByLabel('View', { exact: true }).selectOption('phone'); await ready(d);
    await d.page.screenshot({ path: '.qa-output/feature-qa/review-phone.png' });
    const fits = await d.page.locator('.review-dialog').evaluate((e) => e.getBoundingClientRect().width <= window.innerWidth && e.scrollWidth <= e.clientWidth + 2);
    assert.ok(fits, 'dialog fits the viewport');
    assert.deepEqual(d.errors, []); await d.context.close();
  });
  it('applies an independent panel override and clears it with undo support', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 });
    assert.ok(await d.press('Rulers ▾')); assert.ok(await d.press('Saved setups & construction…'));
    await d.page.getByLabel('Perspective scope', { exact: true }).selectOption('0');
    await d.page.getByRole('button', { name: 'Apply setup', exact: true }).click();
    const p = await d.pageData();
    assert.equal(p.perspective, undefined); assert.equal(p.perspectivePanels.length, 1);
    assert.ok(await d.press('Rulers ▾')); assert.ok(await d.press('Saved setups & construction…'));
    await d.page.getByLabel('Perspective scope', { exact: true }).selectOption('0');
    await d.page.getByRole('button', { name: 'Clear override', exact: true }).click();
    assert.equal((await d.pageData()).perspectivePanels, undefined);
    await d.page.evaluate(() => window.__inkflo.undo());
    assert.deepEqual((await d.pageData()).perspectivePanels, p.perspectivePanels);
    assert.deepEqual(d.errors, []); await d.context.close();
  });
  it('saves optional staging notes through Layout and restores them with undo', async () => {
    const d = await openDesk(browser, server.url, 'layout', { width: 1800 });
    // Selecting the rhythm segment selects the corresponding derived panel.
    await d.page.locator('.rhythm-seg').first().click();
    await d.page.getByText('Staging and acting', { exact: true }).click();
    await d.page.getByLabel('Acting note', { exact: true }).fill('Hesitates before entering');
    await d.page.getByLabel('Acting note', { exact: true }).press('Tab');
    assert.equal((await d.pageData()).beats[0].staging.acting, 'Hesitates before entering');
    await d.page.getByLabel('Focal entry marker', { exact: true }).check();
    assert.deepEqual((await d.pageData()).beats[0].staging.entry, { x: .5, y: .5 });
    await d.page.getByLabel('entry x percent', { exact: true }).fill('25');
    await d.page.getByLabel('entry x percent', { exact: true }).press('Tab');
    assert.equal((await d.pageData()).beats[0].staging.entry.x, .25);
    await d.page.evaluate(() => window.__inkflo.undo());
    assert.equal((await d.pageData()).beats[0].staging.entry.x, .5);
    await settle(d.page); await d.page.reload(); await d.page.waitForTimeout(1500);
    assert.equal((await d.pageData()).beats[0].staging.acting, 'Hesitates before entering');
    assert.deepEqual(d.errors, []); await d.context.close();
  });
});
