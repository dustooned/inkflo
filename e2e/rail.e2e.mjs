// The tool rail keeps its names on short windows: tools that don't fit move into More.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

describe('tool rail names', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  const rail = (page) => page.evaluate(() => {
    const el = document.querySelector('.rail');
    const tools = [...el.querySelectorAll('.tool')];
    return {
      names: tools.map((b) => b.querySelector('em').textContent),
      unnamed: tools.filter((b) => !b.querySelector('em').getClientRects().length).length,
      short: tools.filter((b) => b.getBoundingClientRect().height < 43.5).length,
      overflow: el.scrollHeight - el.clientHeight,
    };
  });
  const size = async (d, height) => { await d.page.setViewportSize({ width: 1400, height }); await d.page.waitForTimeout(400); return rail(d.page); };

  it('names every Draw tool it shows, at tall, laptop and short heights', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1400 });
    const all = await size(d, 1300);
    assert.equal(all.names.includes('More'), false, 'a tall window shows every tool');
    for (const height of [900, 768, 620]) {
      const r = await size(d, height);
      assert.equal(r.unnamed, 0, `every tool is named at ${height}`);
      assert.equal(r.short, 0, `touch-sized at ${height}`);
      assert.ok(r.overflow <= 1, `no scrolling at ${height} (${r.overflow}px over)`);
      for (const keep of ['Brush', 'Pencil', 'Eraser', 'Colour', 'Select', 'Transform']) assert.ok(r.names.includes(keep), `${keep} stays at ${height}: ${r.names}`);
    }
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('moves the less used tools first, and a tool picked from More joins the rail', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1400 });
    const full = (await size(d, 1300)).names;
    const r = await size(d, 900);
    assert.ok(r.names.includes('More'));
    const hidden = full.filter((n) => !r.names.includes(n));
    const rare = ['Liquify', 'Clone', 'Edit lines', 'Paint tone', 'Select lines', 'Position image', 'Artist mark'];
    assert.ok(hidden.every((n) => rare.includes(n)), `only rarely used tools leave at 900: ${hidden}`);
    await d.page.locator('.rail-more').click();
    const menu = d.page.getByRole('menu', { name: 'More tools' });
    assert.equal(await menu.getByRole('menuitem').count(), hidden.length);
    await menu.getByRole('menuitem', { name: new RegExp(hidden[0]) }).click();
    await d.page.waitForTimeout(300);
    assert.ok((await rail(d.page)).names.includes(hidden[0]), 'the current tool is on the rail');
    assert.equal((await rail(d.page)).unnamed, 0);
    await d.context.close();
  });
});
