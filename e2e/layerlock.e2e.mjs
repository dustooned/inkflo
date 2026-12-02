// Lock transparent pixels and Clip to layer below, driven through the real layers panel.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, settle, startServer } from './harness.mjs';

describe('layer lock and clipping', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  /** How many pixels on the layer have any paint. */
  const painted = (d, layerId) => d.page.evaluate(([pid, lid]) => {
    const s = window.__inkflo;
    const art = s.ensureArt(s.book.pages.find((p) => p.id === pid));
    const c = art.planes[lid];
    if (!c || !c.width) return 0;
    const px = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i]) n++;
    return n;
  }, [d.ids[1], layerId]);

  /** The layers of the first panel group, top first. */
  const layers = async (d) => (await d.pageData()).groups.find((g) => g.kind === 'panel').layers;

  /** Open a layer's options and set one of its checkboxes by its text. */
  async function setOption(d, layerName, label, on) {
    await d.page.getByRole('button', { name: `${layerName} options` }).click();
    const box = d.page.getByLabel(label, { exact: true });
    await box.waitFor();
    if ((await box.isChecked()) !== on) await box.setChecked(on);
    await d.page.waitForTimeout(300);
  }

  it('lock transparent pixels: paint stays on what is drawn, and survives a reload', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1400 });
    await d.drag([[450, 300], [600, 300]]);
    const [ink] = await layers(d);
    const first = await painted(d, ink.id);
    assert.ok(first > 0, 'the first stroke painted');

    await setOption(d, 'Ink', 'Lock transparent pixels', true);
    assert.equal((await layers(d))[0].lockAlpha, true, 'the switch is saved on the layer');

    // a stroke on empty ground changes nothing while locked
    await d.drag([[450, 400], [600, 400]]);
    assert.equal(await painted(d, ink.id), first, 'nothing painted on transparent pixels');
    const locked = (await layers(d))[0].strokes;
    assert.equal(locked.length, 2);
    assert.equal(locked[1].lock, true, 'the stroke remembers it was locked');
    assert.equal(locked[0].lock, undefined);

    // a stroke across the first one only touches the first one: no new pixels past its edge
    await d.drag([[520, 250], [520, 350]]);
    const crossing = await painted(d, ink.id);
    assert.ok(crossing <= first, `no pixels added outside the old stroke (${first} -> ${crossing})`);

    // unlocked, the same ground paints
    await setOption(d, 'Ink', 'Lock transparent pixels', false);
    await d.drag([[450, 450], [600, 450]]);
    const after = await painted(d, ink.id);
    assert.ok(after > crossing, 'unlocked strokes paint on empty ground again');

    // a reload rebuilds the layer from its strokes and gets the same pixels
    await settle(d.page);
    await d.page.reload();
    await d.page.waitForTimeout(1500);
    const [reloaded] = await layers(d);
    assert.equal(await painted(d, reloaded.id), after, 'replay matches what was drawn');
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('clip to layer below: a layer shows only over the layer under it', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1400 });
    // ink under, pencil over: the pencil line runs past the end of the ink line
    await d.drag([[450, 300], [560, 300]]);
    await d.page.keyboard.press('p');
    await d.page.waitForTimeout(250);
    await d.drag([[450, 300], [720, 300]]);
    const stack = await layers(d);
    assert.deepEqual(stack.map((l) => l.type), ['pencil', 'ink'], 'pencil sits above ink');

    /** The most pencil-blue pixel in a small box around a point on the page canvas. */
    const blue = (x) => d.page.evaluate((px) => {
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
      const r = c.getBoundingClientRect();
      const k = c.width / r.width;
      const g = c.getContext('2d', { willReadFrequently: true });
      let best = 0;
      for (let dy = -8; dy <= 8; dy += 2) {
        const p = g.getImageData(Math.round((px.x - r.x) * k), Math.round((px.y + dy - r.y) * k), 1, 1).data;
        best = Math.max(best, p[2] - p[0]);
      }
      return best;
    }, { x: x + d.OX, y: 300 });

    const past = await blue(660);
    assert.ok(past > 15, `the pencil shows past the ink line before clipping (${past})`);

    await setOption(d, 'Pencil', 'Clip to layer below', true);
    await d.page.waitForTimeout(400);
    assert.equal((await layers(d))[0].clipBelow, true);
    assert.ok((await blue(660)) < 8, 'clipped: nothing shows past the ink line');

    // the bottom layer has nothing to clip to, so its switch is off limits
    await d.page.getByRole('button', { name: 'Ink options' }).click();
    assert.equal(await d.page.getByLabel('Clip to layer below', { exact: true }).isDisabled(), true);

    await setOption(d, 'Pencil', 'Clip to layer below', false);
    await d.page.waitForTimeout(400);
    assert.ok((await blue(660)) > 15, 'unclipped: the pencil shows again');
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });
});
