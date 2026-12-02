// Changing desk: the rail's mark follows, the tools fade in and a press ends it, and each page keeps its view.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

describe('desk motion', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  const markAt = (d) => d.page.evaluate(() => {
    const rail = document.querySelector('.stagerail');
    const i = [...rail.querySelectorAll(':scope > button')].findIndex((b) => b.getAttribute('aria-current') === 'true');
    const b = rail.querySelectorAll(':scope > button')[i];
    const m = rail.querySelector('.railmark');
    return { want: b.offsetLeft + 16, got: new DOMMatrix(getComputedStyle(m).transform).m41, has: !!m };
  });
  const goDesk = async (d, name) => {
    await d.page.locator('.stagerail').getByRole('button', { name: new RegExp('^' + name, 'i') }).click();
    await d.page.waitForTimeout(900);
  };
  const zoomOf = async (d) => parseInt(await d.zoomLabel(), 10);

  it('puts the rail mark under the current desk and moves it when the desk changes', async () => {
    const d = await openDesk(browser, server.url, 'layout', { width: 1400 });
    let m = await markAt(d);
    assert.ok(m.has);
    assert.ok(Math.abs(m.got - m.want) < 1, `mark under Layout: ${JSON.stringify(m)}`);
    await goDesk(d, 'Draw');
    m = await markAt(d);
    assert.ok(Math.abs(m.got - m.want) < 1, `mark under Draw: ${JSON.stringify(m)}`);
    assert.equal(await d.page.locator('.stagerail .railmark').count(), 1, 'one mark, not one per desk');
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('fades the tools in on a desk change and a press ends it at once', async () => {
    const d = await openDesk(browser, server.url, 'layout', { width: 1400 });
    await d.page.waitForTimeout(600);
    assert.equal(await d.page.locator('.screen.arrive').count(), 0, 'opening a desk from nowhere does not animate');
    await d.page.locator('.stagerail').getByRole('button', { name: /^Draw/i }).click();
    await d.page.waitForSelector('.screen.arrive', { timeout: 4000 });
    await d.page.mouse.move(700, 450);
    await d.page.mouse.down();
    await d.page.mouse.up();
    await d.page.waitForTimeout(60);
    assert.equal(await d.page.locator('.screen.arrive').count(), 0, 'a press ends the arrival');
    // and it ends by itself
    await d.page.locator('.stagerail').getByRole('button', { name: /^Caption/i }).click();
    await d.page.waitForSelector('.screen.arrive', { timeout: 4000 });
    await d.page.waitForTimeout(700);
    assert.equal(await d.page.locator('.screen.arrive').count(), 0);
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('keeps a page\'s zoom between Layout, Draw and Caption, and gives Print its own', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1400 });
    assert.equal(await zoomOf(d), 100);
    await d.page.keyboard.down('Control');
    await d.page.mouse.move(700, 450);
    for (let i = 0; i < 4; i++) await d.page.mouse.wheel(0, -120);
    await d.page.keyboard.up('Control');
    await d.page.waitForTimeout(250);
    const zoomed = await zoomOf(d);
    assert.ok(zoomed > 100, `zoomed in: ${zoomed}`);

    await goDesk(d, 'Caption');
    assert.equal(await zoomOf(d), zoomed, 'Caption opens at the same zoom');
    await goDesk(d, 'Layout');
    assert.equal(await zoomOf(d), zoomed, 'so does Layout');
    await goDesk(d, 'Print');
    const print = await zoomOf(d);
    assert.ok(Number.isFinite(print), 'Print has a zoom label');
    assert.notEqual(print, zoomed, 'Print frames the page its own way');
    await goDesk(d, 'Draw');
    assert.equal(await zoomOf(d), zoomed, 'and Draw still has it');
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });
});
