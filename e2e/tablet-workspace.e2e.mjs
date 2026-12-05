import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

async function display(page) {
  const direct = page.locator('button[aria-label="Display settings"]:visible');
  if (await direct.count()) await direct.first().click();
  else if (await page.getByRole('button', { name: 'View ▾', exact: true }).isVisible()) {
    await page.getByRole('button', { name: 'View ▾', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Display settings…', exact: true }).click();
  } else {
    await page.getByRole('button', { name: 'More document actions', exact: true }).click();
    await page.getByRole('button', { name: 'Display settings', exact: true }).click();
  }
  return page.getByRole('dialog', { name: 'Display', exact: true });
}
async function layout(page, name) {
  const menu = await display(page);
  await menu.getByRole('group', { name: 'Layout', exact: true }).getByRole('button', { name, exact: true }).click();
  await page.waitForTimeout(100);
}
const snapshot = page => page.evaluate(() => {
  const s = window.__inkflo, p = s.book.pages[0], art = s.ensureArt(p);
  return { groups: structuredClone(p.groups), ink: localStorage.getItem('inkflo.ink.v1'),
    planes: Object.fromEntries(Object.entries(art.planes).map(([id, c]) => [id, c.toDataURL()])) };
});
async function reachable(page, selector) {
  return page.locator(selector).evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.top >= 0
      && r.right <= innerWidth && r.bottom <= innerHeight
      && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });
}
describe('tablet drawing workspace', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  it('switches Studio, Simple and Focus without losing pixels, selected lines, layer, brush values, view or undo', async () => {
    const d = await openDesk(browser, server.url, 'draw'), page = d.page;
    await page.getByLabel('Size in pt', { exact: true }).fill('9');
    await page.getByLabel('Size in pt', { exact: true }).press('Tab');
    await page.getByLabel('Opacity in %', { exact: true }).fill('67');
    await page.getByLabel('Opacity in %', { exact: true }).press('Tab');
    await d.drag([[450, 280], [600, 280]]);
    await page.keyboard.press('v');
    await d.drag([[450, 360], [520, 400], [600, 360]]);
    const vectorId = (await d.pageData()).groups.flatMap(g => g.layers).find(l => l.vector).id;
    await page.getByRole('complementary', { name: 'Inspector' }).locator(`[data-focus="layer-${vectorId}"]`).click();
    await page.keyboard.press('q');
    await d.click(520, 400);
    await page.getByRole('button', { name: 'Deselect', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Deselect', exact: true }).isEnabled(), true, 'line selected before changing the view');
    await page.locator('button[aria-label="Canvas view"]:visible').click();
    const view = page.getByRole('dialog', { name: 'Canvas view', exact: true });
    await view.getByLabel('Canvas zoom', { exact: true }).fill('125');
    await view.getByLabel('Canvas rotation', { exact: true }).fill('15');
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('button', { name: 'Deselect', exact: true }).isEnabled(), true, 'view menu preserves selection');
    const original = await snapshot(page);
    const pinned = await page.locator('.ctx .layer-trigger small').textContent();
    await page.evaluate(() => { window.__tabletCanvas = document.querySelector('canvas.view'); });
    for (const name of ['Simple', 'Focus', 'Studio']) {
      await layout(page, name);
      assert.deepEqual(await snapshot(page), original);
      assert.equal(await page.evaluate(() => window.__tabletCanvas === document.querySelector('canvas.view')), true);
      assert.equal(await page.locator('button[aria-label="Canvas view"]:visible').textContent(), '125% · 15°');
      assert.equal(await page.locator('.layer-trigger:visible small').first().textContent(), pinned);
      assert.equal(await page.getByRole('button', { name: 'Deselect', exact: true }).isEnabled(), true);
      assert.equal(await page.locator('.rail button[aria-pressed="true"]').getAttribute('aria-label'), 'Select');
    }
    await page.getByRole('button', { name: 'Undo', exact: true }).filter({ visible: true }).click();
    assert.notDeepEqual((await snapshot(page)).groups, original.groups, 'layout switches add no undo step');
    await page.getByRole('button', { name: 'Redo', exact: true }).filter({ visible: true }).click();
    assert.deepEqual(await snapshot(page), original);
    await layout(page, 'Simple');
    await page.evaluate(async () => { await window.__inkflo.saver.flush(); await window.__inkflo.saver.idle(); });
    await page.reload();
    await page.locator('.screen.simple .canvas-controls').waitFor();
    await page.waitForTimeout(300);
    assert.deepEqual(await snapshot(page), original, 'saved artwork and brush preferences survive reload');
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('keeps layers reachable and mirrors tools, brush controls and layer status in both tablet orientations', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1024, touch: true }), page = d.page;
    await d.drag([[450, 300], [540, 340]]);
    await page.keyboard.press('p');
    await d.drag([[450, 400], [540, 440]]);
    await layout(page, 'Simple');
    for (const viewport of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
      await page.setViewportSize(viewport);
      for (const hand of ['right', 'left']) {
        const menu = await display(page);
        await menu.getByLabel('Handedness').selectOption(hand);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
        assert.equal(await reachable(page, '.canvas-controls .layer-trigger'), true);
        assert.equal(await reachable(page, '.rail .tool[aria-pressed="true"]'), true);
        assert.equal(await reachable(page, '.chrome-nav button[aria-label="Undo"]'), true);
        const positions = await page.evaluate(() => ({ rail: document.querySelector('.rail').getBoundingClientRect().x,
          brush: document.querySelector('.brush-controls').getBoundingClientRect().x }));
        assert.equal(positions.rail > positions.brush, hand === 'right');
        await page.locator('.ctx').evaluate(el => { el.scrollLeft = el.scrollWidth; });
        assert.equal(await reachable(page, '.canvas-controls .layer-trigger'), true, 'Layers is independent of the options scroll');
        const before = await snapshot(page);
        await page.locator('.canvas-controls .layer-trigger').click();
        const layers = page.getByRole('dialog', { name: 'Layers', exact: true });
        if (hand === 'right' && viewport.width === 1024) await page.screenshot({ path: 'node_modules/.cache/tablet-workspace-layers.png' });
        await layers.getByRole('button', { name: 'Close layers', exact: true }).click();
        assert.deepEqual(await snapshot(page), before, 'opening and closing layers makes no marks or edits');
        assert.equal(await page.locator('.canvas-controls .layer-trigger').getAttribute('aria-expanded'), 'false');
        assert.equal(await page.locator('.canvas-controls .layer-trigger').evaluate(el => el === document.activeElement), true);
        await page.locator('.rail').getByRole('button', { name: 'More tools', exact: true }).click();
        const inward = await page.getByRole('dialog', { name: 'More tools', exact: true }).evaluate((el, hand) => {
          const menu = el.getBoundingClientRect(), rail = document.querySelector('.rail').getBoundingClientRect();
          return hand === 'left' ? menu.left >= rail.right : menu.right <= rail.left;
        }, hand);
        assert.equal(inward, true, 'tool menu opens toward the canvas');
        await page.keyboard.press('Escape');
      }
    }
    await page.locator('.canvas-controls .layer-trigger').click();
    let layers = page.getByRole('dialog', { name: 'Layers', exact: true });
    await layers.locator('.layer-select').first().click();
    await layers.getByRole('button', { name: 'Pencil options', exact: true }).click();
    await layers.getByLabel('Lock transparent pixels', { exact: true }).check();
    await layers.getByLabel('Clip to layer below', { exact: true }).check();
    await layers.getByRole('button', { name: 'Close layers', exact: true }).click();
    assert.match(await page.locator('.canvas-controls .layer-trigger').getAttribute('aria-description'), /Pencil.*Alpha locked.*Clipped/);
    await page.screenshot({ path: 'node_modules/.cache/tablet-workspace-left.png' });
    await page.getByRole('button', { name: 'Undo', exact: true }).filter({ visible: true }).click();
    assert.doesNotMatch(await page.locator('.canvas-controls .layer-trigger').getAttribute('aria-description'), /Clipped/);
    await layout(page, 'Focus');
    await page.getByRole('button', { name: 'Pin interface', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.screen').classList.contains('chrome-hidden'));
    assert.equal(await page.locator('.canvas-controls').evaluate(el => el.inert), true, 'hidden controls leave the tab order');
    await page.keyboard.press('Shift');
    assert.equal(await page.locator('.canvas-controls').evaluate(el => el.inert), false, 'keyboard wakes the controls');
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('opens Replace Image from the selected image in Simple layers and cancels without changing artwork', async () => {
    const d = await openDesk(browser, server.url, 'draw'), page = d.page;
    await page.getByRole('button', { name: 'Actions ▾', exact: true }).click();
    await page.getByRole('button', { name: 'Place image', exact: true }).click();
    const place = page.getByRole('dialog', { name: 'Place an image', exact: true });
    const bytes = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 32;
      const g = c.getContext('2d'); g.fillStyle = '#2468ff'; g.fillRect(8, 8, 16, 16); return c.toDataURL().split(',')[1]; });
    await place.getByLabel('Image file').setInputFiles({ name: 'Artwork.png', mimeType: 'image/png', buffer: Buffer.from(bytes, 'base64') });
    await place.getByRole('button', { name: 'Place image', exact: true }).click();
    await layout(page, 'Simple');
    await page.setViewportSize({ width: 768, height: 1024 });
    assert.match(await page.locator('.canvas-controls .layer-trigger small').textContent(), /Artwork/);
    const before = await snapshot(page);
    await page.locator('.canvas-controls .layer-trigger').click();
    await page.getByRole('dialog', { name: 'Layers', exact: true }).getByRole('button', { name: 'Replace image', exact: true }).click();
    const replace = page.getByRole('dialog', { name: 'Replace image', exact: true });
    await replace.getByLabel('Replacement image file').setInputFiles({ name: 'Revision.png', mimeType: 'image/png', buffer: Buffer.from(bytes, 'base64') });
    await replace.getByText(/Review the page before replacing/).waitFor();
    await replace.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await snapshot(page), before);
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });
});
