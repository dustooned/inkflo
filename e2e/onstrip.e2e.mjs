// The stage-corner strip of what is switched on: empty when normal, a chip per setting, a tap turns it off.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

describe('what is switched on', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  const chips = (d) => d.page.$$eval('.onstrip .onchip', (els) => els.map((e) => e.querySelector('span').textContent));
  const stripShown = (d) => d.page.$eval('.onstrip', (e) => !e.hidden && e.getClientRects().length > 0);

  it('shows symmetry and a pinned layer, and a tap on a chip turns each off', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1400 });
    assert.equal(await stripShown(d), false, 'nothing on: nothing shown');

    // symmetry, from the Actions menu
    await d.page.getByRole('button', { name: /^Actions/ }).click();
    await d.page.getByLabel('Symmetry', { exact: true }).selectOption('vertical');
    await d.page.keyboard.press('Escape');
    await d.page.waitForTimeout(200);
    assert.deepEqual(await chips(d), ['Symmetry: vertical']);
    assert.equal(await stripShown(d), true);

    // a stroke now carries the symmetry, so the strip is telling the truth
    await d.drag([[450, 300], [520, 330]]);
    const stroke = (await d.pageData()).groups.flatMap((g) => g.layers).flatMap((l) => l.strokes)[0];
    assert.equal(stroke.symmetry.mode, 'vertical');

    // pin drawing to the layer just made
    await d.page.getByRole('complementary', { name: 'Inspector' }).locator('.layer-select').first().click();
    await d.page.waitForTimeout(250);
    const pinned = (await chips(d)).find((t) => t.startsWith('Drawing on'));
    assert.ok(pinned, `a pinned-layer chip appears: ${await chips(d)}`);

    // tap the symmetry chip: it goes off, says so, and the setting is really off
    await d.page.getByRole('button', { name: /Symmetry: vertical/ }).click();
    await d.page.waitForTimeout(250);
    assert.ok(!(await chips(d)).some((t) => t.startsWith('Symmetry')), 'the symmetry chip is gone');
    assert.match(await d.page.$eval('.messagebar', (e) => e.textContent), /Symmetry off/);
    assert.equal(await d.page.evaluate(() => JSON.parse(localStorage.getItem('inkflo.ink.v1') ?? '{}').symmetry), 'off');

    // tap the layer chip: back to following the panel under the pen
    await d.page.getByRole('button', { name: /^Drawing on/ }).click();
    await d.page.waitForTimeout(250);
    assert.deepEqual(await chips(d), []);
    assert.equal(await stripShown(d), false, 'all normal again: hidden');
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('names a locked or clipped layer once drawing is pinned to it, and a tap undoes it', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1400 });
    await d.drag([[450, 300], [560, 300]]);
    await d.page.keyboard.press('p');
    await d.page.waitForTimeout(250);
    await d.drag([[450, 340], [600, 340]]);
    const inspector = d.page.getByRole('complementary', { name: 'Inspector' });
    // pin to the pencil layer (the top one) and switch both flags on from its options
    await inspector.locator('.layer-select').first().click();
    await inspector.getByRole('button', { name: 'Pencil options' }).click();
    await d.page.getByLabel('Lock transparent pixels', { exact: true }).setChecked(true);
    await d.page.getByLabel('Clip to layer below', { exact: true }).setChecked(true);
    await d.page.waitForTimeout(300);
    assert.deepEqual((await chips(d)).filter((t) => !t.startsWith('Drawing on')).sort(), ['Clipped to layer below', 'Transparent pixels locked']);

    await d.page.getByRole('button', { name: /Transparent pixels are locked/ }).click();
    await d.page.waitForTimeout(250);
    const flags = async () => { const [l] = (await d.pageData()).groups.find((g) => g.kind === 'panel').layers; return [l.lockAlpha, l.clipBelow]; };
    assert.deepEqual(await flags(), [undefined, true], 'only the lock went off');
    await d.page.getByRole('button', { name: /clipped to the layer below/ }).click();
    await d.page.waitForTimeout(250);
    assert.deepEqual(await flags(), [undefined, undefined]);
    // each was one undo step, so the pen's history still works
    await d.page.keyboard.press('Control+z');
    await d.page.waitForTimeout(250);
    assert.deepEqual(await flags(), [undefined, true], 'undo brings the clip back');
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('stays clear of the brush controls in the Studio and Simple layouts', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1400 });
    await d.page.evaluate(() => localStorage.setItem('inkflo.ink.v1', JSON.stringify({ symmetry: 'radial' })));
    await d.page.reload();
    await d.page.waitForTimeout(1500);
    for (const layout of ['studio', 'simple']) {
      await d.page.evaluate((l) => { const k = 'inkflo.prefs.v1'; const p = JSON.parse(localStorage.getItem(k) ?? '{}'); p.layout = l; localStorage.setItem(k, JSON.stringify(p)); }, layout);
      await d.page.reload();
      await d.page.waitForTimeout(1500);
      const box = await d.page.evaluate(() => {
        const r = (sel) => { const e = document.querySelector(sel); if (!e || e.hidden) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
        return { strip: r('.onstrip'), side: r('.brush-controls') };
      });
      assert.ok(box.strip && box.strip.w > 0, `${layout}: the strip shows`);
      if (box.side) {
        const apart = box.strip.x >= box.side.x + box.side.w || box.strip.y >= box.side.y + box.side.h || box.strip.y + box.strip.h <= box.side.y;
        assert.ok(apart, `${layout}: the strip does not cover the brush controls ${JSON.stringify(box)}`);
      }
    }
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });
});
