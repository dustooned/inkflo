import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

describe('captured stroke input', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  it('keeps tilted pencil pixels and sample timing through undo, redo, reload and explicit rebuild', async () => {
    const d = await openDesk(browser, server.url, 'draw'), page = d.page;
    await page.getByRole('button', { name: 'Pencil', exact: true }).click();
    const cdp = await d.context.newCDPSession(page);
    const origin = Date.now() / 1000;
    const samples = [[440, 340, .4, 15, -10, 0], [480, 345, .6, 60, 20, .02],
      [550, 360, .8, 55, 30, .08], [610, 350, .5, 35, 15, .18]];
    for (const [i, [x, y, force, tiltX, tiltY, dt]] of samples.entries()) {
      await cdp.send('Input.dispatchMouseEvent', { type: i ? 'mouseMoved' : 'mousePressed',
        x: x + d.OX, y, button: 'left', buttons: 1, clickCount: i ? 0 : 1,
        pointerType: 'pen', force, tiltX, tiltY, timestamp: origin + dt });
    }
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 610 + d.OX, y: 350,
      button: 'left', buttons: 0, clickCount: 1, pointerType: 'pen', force: 0, timestamp: origin + .19 });
    const capture = () => page.evaluate(() => {
      const s = window.__inkflo, p = s.book.pages[0];
      const l = p.groups.flatMap(g => g.layers).find(l => l.strokes.length);
      if (!l) return null;
      const c = s.ensureArt(p).planes[l.id];
      return { stroke: structuredClone(l.strokes[0]), pixels: c.toDataURL() };
    });
    const original = await capture();
    assert.ok(original);
    assert.equal(original.stroke.timeDpi, 300);
    assert.equal(original.stroke.time.length, original.stroke.pts.length);
    assert.ok(original.stroke.tiltX.some(t => t > 50));
    assert.ok(original.stroke.tiltY.some(t => t > 10));
    assert.ok(original.stroke.time.at(-1) > 100, 'real elapsed timing, not synthetic 8 ms samples');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.equal(await capture(), null);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    assert.deepEqual(await capture(), original);
    await page.evaluate(async () => { await window.__inkflo.saver.flush(); await window.__inkflo.saver.idle(); });
    await page.reload();
    await page.locator('.screen[data-desk="draw"]').waitFor();
    await page.waitForFunction(() => {
      const s = window.__inkflo, p = s?.book?.pages[0];
      const l = p?.groups.flatMap(g => g.layers).find(l => l.strokes.length);
      return l && s.art.get(p.id)?.planes[l.id]?.width > 0;
    });
    assert.deepEqual(await capture(), original);
    await page.getByRole('button', { name: 'Actions ▾', exact: true }).click();
    await page.getByRole('button', { name: /Rebuild from strokes/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Rebuild', exact: true }).click();
    await page.getByText(/Rebuilt in/).waitFor();
    assert.deepEqual(await capture(), original, 'explicit rebuild reproduces the original pixels and input');
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });
});
