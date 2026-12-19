// Where the keyboard goes when a menu, dialog or bar closes or is rebuilt, and the deeper windows
// the accessibility test does not open.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, openDesk, startServer } from './harness.mjs';

const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const axeNow = async (page) => {
  await page.evaluate(AXE);
  return page.evaluate(async () => (await axe.run([...document.querySelectorAll('dialog[open], .pop')].pop() ?? document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`));
};
const at = (page) => page.evaluate(() => { const e = document.activeElement; return e === document.body ? 'nowhere' : (e.getAttribute('aria-label') || e.textContent).trim(); });
/** Focus a button by the start of its name and press Enter on it. */
const enter = async (page, name) => {
  const ok = await page.evaluate((n) => {
    const root = [...document.querySelectorAll('dialog[open], .pop')].pop() ?? document;
    const b = [...root.querySelectorAll('button')].find((x) => x.getClientRects().length && (x.getAttribute('aria-label') || x.textContent).trim().startsWith(n));
    b?.focus(); return !!b;
  }, name);
  assert.ok(ok, `no button "${name}"`);
  await page.keyboard.press('Enter'); await page.waitForTimeout(900);
};

describe('the keyboard keeps its place', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  it('a dialog opened from a menu gives focus back to the menu button, and is named and valid', async () => {
    const d = await openDesk(browser, server.url, 'draw');
    await d.page.emulateMedia({ reducedMotion: 'reduce' });
    for (const [menu, item] of [['Actions', 'Customize canvas quick actions'], ['Actions', 'Rebuild from strokes'], ['View', 'Comic review']]) {
      await enter(d.page, menu);
      await enter(d.page, await d.page.evaluate((t) => { const b = [...document.querySelectorAll('.pop button')].find((x) => x.textContent.includes(t)); return (b?.getAttribute('aria-label') || b?.textContent || t).trim(); }, item));
      const dialog = await d.page.evaluate(() => document.querySelector('dialog[open]')?.getAttribute('aria-label'));
      assert.ok(dialog, `${item}: a named dialog opened`);
      assert.deepEqual(await axeNow(d.page), [], item);
      await d.page.keyboard.press('Escape'); await d.page.waitForTimeout(900);
      assert.match(await at(d.page), new RegExp(`^${menu}`), `after ${item}`);
    }
    await d.context.close();
  });

  it('choosing from a menu that rebuilds the bar, or changes desk, keeps a place', async () => {
    const d = await openDesk(browser, server.url, 'draw');
    await enter(d.page, 'Select: selection tools'); await enter(d.page, 'Magnetic lasso');
    assert.match(await at(d.page), /^(Select|Selection)/, 'after choosing a selection tool');
    await enter(d.page, 'Layout');
    assert.match(d.page.url(), /\/layout$/);
    assert.notEqual(await at(d.page), 'nowhere', 'after changing desk');
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('a mouse user is left alone, so Space and the letter keys stay the canvas’s', async () => {
    const d = await openDesk(browser, server.url, 'draw');
    await d.page.getByRole('button', { name: 'Select: selection tools' }).click();
    await d.page.locator('.pop').getByRole('button', { name: /Magnetic lasso/ }).click();
    await d.page.waitForTimeout(900);
    assert.equal(await at(d.page), 'nowhere');
    await d.context.close();
  });

  it('the gestures table and the page templates have no axe violations', async () => {
    const d = await openDesk(browser, server.url, 'draw');
    await d.page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(d.page, 'View'); await enter(d.page, 'Display settings'); await enter(d.page, 'Gestures');
    assert.deepEqual(await axeNow(d.page), []);
    await d.page.keyboard.press('Escape');
    await d.page.goto(`${server.url}#book/${d.ids[0]}`); await d.page.waitForSelector('.pagecard');
    await enter(d.page, 'From template');
    assert.equal(await d.page.evaluate(() => !!document.querySelector('dialog[open] .template-card')), true);
    assert.deepEqual(await axeNow(d.page), []);
    await d.context.close();
  });
});
