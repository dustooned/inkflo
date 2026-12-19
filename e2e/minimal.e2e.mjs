import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); server?.stop(); });

it('Minimal puts tools, settings, pages and layers in four corner bubbles and lends the real controls', async () => {
  const d = await openDesk(browser, server.url, 'draw');
  await d.page.evaluate(async () => { const { setPrefs } = await import('/src/ui/prefs.ts'); setPrefs({ layout: 'minimal' }); });
  const screen = d.page.locator('.screen');
  await d.page.waitForFunction(() => document.querySelector('.screen')?.classList.contains('minimal'));
  for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
    assert.equal(await screen.locator(`[data-corner="${corner}"]`).isVisible(), true, corner);
  }
  // the desk bar, tool rail and inspector make way for the bubbles
  assert.equal(await screen.locator('.work > .rail').isVisible(), false);

  // Tools: pick a tool, and the bubble wears its name
  await screen.locator('[data-corner="top-left"] button').first().click();
  await d.page.getByRole('menuitemradio', { name: /Pencil/ }).click();
  assert.match(await screen.locator('[data-corner="top-left"] button').first().getAttribute('aria-label'), /Tools: Pencil/);

  // Layers: the real inspector is lent to the bubble and comes back on Escape
  await d.page.getByRole('button', { name: 'Layers', exact: true }).click();
  assert.equal(await d.page.locator('.corner-pop > .insp').count(), 1);
  await d.page.keyboard.press('Escape');
  assert.equal(await d.page.locator('.work > .insp').count(), 1);

  // Page and desks: the menu moves between desks
  await d.page.getByRole('button', { name: 'Page and desks' }).click();
  await d.page.getByRole('menuitemradio', { name: 'Caption' }).click();
  await d.page.waitForFunction(() => location.hash.endsWith('/caption'));
  await d.page.waitForSelector('.screen[data-desk="caption"].minimal [data-corner="bottom-right"] button');
  assert.equal(await d.page.locator('.screen[data-desk="caption"] [data-corner="bottom-right"] button').getAttribute('aria-label'), 'Balloon');
  assert.equal(await d.page.locator('.screen[data-desk="caption"] [data-corner="bottom-right"] button').isVisible(), true);

  // other desks stay Studio
  await d.page.evaluate(() => { location.hash = location.hash.replace(/\/caption$/, '/layout'); });
  await d.page.waitForFunction(() => location.hash.endsWith('/layout') && document.querySelector('.screen[data-desk="layout"]'));
  assert.equal(await d.page.locator('.screen').evaluate((el) => el.classList.contains('minimal')), false);
  assert.deepEqual(d.errors, []);
  await d.context.close();
});
