import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); server?.stop(); });

/** Buttons and fields that are drawn but sit past the screen's edge: unreachable on a phone. */
const offscreen = () => [...document.querySelectorAll('.screen button, .screen select, .screen input')]
  .filter((e) => {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden' || e.closest('.insp, .ctx-more, [hidden]')) return false;
    return r.right > innerWidth + 1 || r.left < -1;
  })
  .map((e) => e.getAttribute('aria-label') || e.textContent.trim());

it('on a phone every desk keeps its controls on screen, and View ▾ holds what the bar hides', async () => {
  const d = await openDesk(browser, server.url, 'caption', { width: 375 });
  await d.page.setViewportSize({ width: 375, height: 812 });
  for (const desk of ['script', 'layout', 'draw', 'caption', 'print']) {
    await d.page.evaluate((s) => { location.hash = location.hash.replace(/\/\w+$/, '/' + s); }, desk);
    await d.page.waitForSelector(`.screen[data-desk="${desk}"]`);
    await d.page.waitForTimeout(500);
    assert.deepEqual(await d.page.evaluate(offscreen), [], desk);
  }
  // Caption: the bar's Export and Inspector are in View ▾
  await d.page.evaluate(() => { location.hash = location.hash.replace(/\/\w+$/, '/caption'); });
  await d.page.waitForSelector('.screen[data-desk="caption"]');
  await d.page.locator('.bar .bar-view').click();
  await d.page.getByRole('menuitem', { name: 'Export files…' }).waitFor();
  assert.equal(await d.page.getByRole('menuitem', { name: 'Show inspector' }).count(), 1);
  await d.page.keyboard.press('Escape');

  // Display settings: the Layout switch shows all four styles in full
  await d.page.locator('.bar .bar-view').click();
  await d.page.getByRole('menuitem', { name: 'Display settings…' }).click();
  const focus = d.page.locator('.pop .seg button', { hasText: 'Focus' });
  const box = await focus.boundingBox();
  assert.ok(box && box.x + box.width <= 375, 'Focus is on screen');
  assert.deepEqual(d.errors, []);
  await d.context.close();
});

it('on a phone Home shows the start cards two by two, and every button is on screen', async () => {
  const d = await openDesk(browser, server.url, 'draw', { width: 375 });
  await d.page.setViewportSize({ width: 375, height: 812 });
  await d.page.evaluate(() => { location.hash = '#home'; });
  await d.page.waitForSelector('.starts .card.new .export-art svg');
  assert.deepEqual(await d.page.evaluate(offscreen), []);
  const tops = await d.page.locator('.starts .card.new').evaluateAll((cards) => cards.map((c) => Math.round(c.getBoundingClientRect().top)));
  assert.equal(tops[0], tops[1], 'two cards share the first row');
  assert.equal(await d.page.getByRole('group', { name: 'Open a file' }).getByRole('button', { name: 'Import .inkflo' }).isVisible(), true);
  assert.deepEqual(d.errors, []);
  await d.context.close();
});
