import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

async function point(page, x, y) {
  return page.evaluate(async ([x, y]) => {
    const { canvasGeometry, HOME_VIEW } = await import('/src/ui/canvasview.ts');
    const p = window.__inkflo.book.pages[0], r = document.querySelector('.stagearea').getBoundingClientRect();
    const q = canvasGeometry(r, { width: p.widthIn, height: p.heightIn }, HOME_VIEW).toStage({ x, y });
    return { x: q.x + r.left, y: q.y + r.top };
  }, [x, y]);
}
async function click(page, x, y, options) { const p = await point(page, x, y); await page.mouse.click(p.x, p.y, options); }
async function menu(page, x = 1.6, y = 1.6) {
  await click(page, x, y, { button: 'right' });
  return page.getByRole('menu', { name: 'Canvas actions', exact: true });
}
async function choose(page, name) {
  await page.getByRole('button', { name: 'Select: selection tools', exact: true }).click();
  await page.getByRole('dialog', { name: 'Selection tools', exact: true }).getByRole('button', { name, exact: true }).click();
}
async function grid(page) {
  return page.evaluate(async () => {
    const { presetCuts, derivePanels } = await import('/src/geom/carve.ts');
    const { syncGroups } = await import('/src/geom/groups.ts');
    const s = window.__inkflo, p = s.book.pages[0];
    s.editPage(p, 'Test panel grid', ['cuts', 'groups'], () => { p.cuts = presetCuts(p, 'grid4'); syncGroups(p, derivePanels(p)); });
    return p.groups.filter(g => g.kind === 'panel').map(g => g.id);
  });
}
async function overlap(page, withVector = false) {
  await grid(page);
  return page.evaluate(async withVector => {
    const { newLayer } = await import('/src/doc/model.ts');
    const { makeCanvas } = await import('/src/io/canvasops.ts');
    const { touchLayer } = await import('/src/draw/residency.ts');
    const { renderVectorLayer } = await import('/src/render/vector.ts');
    const s = window.__inkflo, p = s.book.pages[0], a = s.ensureArt(p), group = p.groups.find(g => g.kind === 'panel');
    const bottom = newLayer('colour'); bottom.name = 'Red paint'; bottom.fillRef = false;
    const plane = makeCanvas(a.width, a.height), g = plane.getContext('2d'); g.fillStyle = '#ff0000';
    g.fillRect(.8 * s.book.dpi, .8 * s.book.dpi, 1.6 * s.book.dpi, 1.6 * s.book.dpi);
    const top = newLayer('colour'); top.name = 'Blue image'; top.fillRef = false;
    top.image = { x: 1.6, y: 1.6, width: 1.6, height: 1.6, rotation: 0, pixelWidth: 100, pixelHeight: 100, credit: 'Student' };
    const blue = makeCanvas(100, 100), b = blue.getContext('2d'); b.fillStyle = '#0000ff'; b.fillRect(30, 30, 40, 40);
    for (const [layer, canvas] of [[bottom, plane], [top, blue]]) {
      a.planes[layer.id] = canvas; a.planeSizes[layer.id] = { width: canvas.width, height: canvas.height }; touchLayer(a, layer.id);
    }
    const vector = newLayer('ink'); vector.name = 'Vector line'; vector.vector = true;
    vector.strokes = [{ pts: [{ x: 1.3, y: 1.6 }, { x: 1.9, y: 1.6 }], w: .08, brushId: 'g-pen', seed: 1, color: '#000000' }];
    if (withVector) { const c = makeCanvas(a.width, a.height); renderVectorLayer(vector, c, s.book.dpi); a.planes[vector.id] = c; touchLayer(a, vector.id); }
    s.editPage(p, 'Test overlap artwork', ['groups'], () => { group.layers = withVector ? [top, vector, bottom] : [top, bottom]; });
    return { top: top.id, bottom: bottom.id, vector: vector.id, group: group.id };
  }, withVector);
}
const snapshot = page => page.evaluate(() => {
  const s = window.__inkflo, p = s.book.pages[0], a = s.ensureArt(p);
  return { groups: structuredClone(p.groups), pixels: Object.fromEntries(Object.entries(a.planes).map(([id, c]) => [id, c.toDataURL()])) };
});
async function saveReload(page) {
  await page.evaluate(async () => { await window.__inkflo.saver.flush(); await window.__inkflo.saver.idle(); });
  await page.reload(); await page.waitForSelector('canvas.view'); await page.waitForTimeout(400);
}
describe('selection and layer fundamentals', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  it('picks renderer-ordered layers, skips transparent image corners and locks, and lets right-click choose underlying artwork', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 }), page = d.page;
    const ids = await overlap(page, true), before = await snapshot(page);
    await choose(page, 'Pick layer on canvas');
    await click(page, 1.6, 1.6);
    assert.match(await page.locator('.ctx .layer-trigger small').textContent(), /Blue image/);
    await click(page, .95, .95);
    assert.match(await page.locator('.ctx .layer-trigger small').textContent(), /Red paint/);
    const actions = await menu(page);
    assert.equal(await actions.getByRole('menuitemcheckbox', { name: /Pick layer: Blue image/ }).count(), 1);
    assert.equal(await actions.getByRole('menuitemcheckbox', { name: /Pick layer: Vector line/ }).count(), 1);
    await page.screenshot({ path: 'node_modules/.cache/canvas-layer-menu.png' });
    await actions.getByRole('menuitemcheckbox', { name: /Pick layer: Red paint/ }).click();
    assert.match(await page.locator('.ctx .layer-trigger small').textContent(), /Red paint/);
    assert.deepEqual(await snapshot(page), before, 'picking is presentation state, not a document edit');
    await page.evaluate(([id]) => { const s = window.__inkflo, p = s.book.pages[0]; s.editPage(p, 'Lock top image', ['groups'], () => { p.groups.flatMap(g => g.layers).find(l => l.id === id).locked = true; }); }, [ids.top]);
    await click(page, 1.6, 1.6);
    assert.match(await page.locator('.ctx .layer-trigger small').textContent(), /Vector line/);
    // Move the panel through its existing transform, then check sampling in page coordinates.
    await page.evaluate(([id]) => { const s = window.__inkflo, p = s.book.pages[0], group = p.groups.find(g => g.id === id);
      s.editPage(p, 'Move test panel', ['groups', 'layout'], () => {
        group.layers[0].locked = false;
        p.layout = { ...p.layout, panelTransforms: [{ at: { x: group.anchor.x / p.widthIn, y: group.anchor.y / p.heightIn }, matrix: [0, 1, -1, 0, 3.7, 0], order: 1 }] };
      }); }, [ids.group]);
    await click(page, 2.1, 1.6);
    assert.match(await page.locator('.ctx .layer-trigger small').textContent(), /Blue image/);
    await page.screenshot({ path: 'node_modules/.cache/canvas-layer-pick.png' });
    await page.evaluate(async ([top, bottom]) => {
      const { touchLayer } = await import('/src/draw/residency.ts');
      const { newLayer } = await import('/src/doc/model.ts');
      const s = window.__inkflo, p = s.book.pages[0], a = s.ensureArt(p), dpi = s.book.dpi;
      a.planes[bottom].getContext('2d').clearRect(1.1 * dpi, 1.1 * dpi, dpi, dpi); touchLayer(a, bottom);
      const background = newLayer('colour'); background.name = 'Hidden by panel paper';
      const plane = document.createElement('canvas'); plane.width = a.width; plane.height = a.height;
      const g = plane.getContext('2d'); g.fillStyle = '#00ff00'; g.fillRect(0, 0, plane.width, plane.height);
      a.planes[background.id] = plane; touchLayer(a, background.id);
      s.editPage(p, 'Clip image to paint', ['groups'], () => {
        p.groups.flatMap(g => g.layers).find(l => l.id === top).clipBelow = true;
        p.groups.find(g => g.kind === 'background').layers.push(background);
      });
    }, [ids.top, ids.bottom]);
    const clipped = await menu(page, 2.25, 1.6);
    assert.equal(await clipped.getByRole('menuitemcheckbox', { name: /Pick layer: Blue image/ }).count(), 0, 'clipped-away pixels do not steal the layer pick');
    assert.equal(await clipped.getByRole('menuitemcheckbox', { name: /Pick layer: Hidden by panel paper/ }).count(), 0, 'a moved panel’s opaque paper blocks picking background art');
    await page.keyboard.press('Escape');
    await page.evaluate(async () => { const { setPrefs } = await import('/src/ui/prefs.ts'); setPrefs({ layout: 'simple' }); });
    for (const viewport of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
      await page.setViewportSize(viewport);
      const reachable = await page.getByRole('button', { name: 'Select: selection tools', exact: true }).evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
      assert.equal(reachable, true, 'selection launcher stays reachable on tablets');
      assert.equal(await page.locator('.rail').getByRole('button', { name: 'Pick layer', exact: true }).isVisible(), true);
    }
    assert.deepEqual(d.errors, []); await d.context.close();
  });

  it('duplicates exactly the contextual layer with independent pixels and one undo step', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 }), page = d.page;
    const ids = await overlap(page), before = await snapshot(page);
    const actions = await menu(page);
    await actions.getByRole('menuitem', { name: 'Duplicate layer: Blue image', exact: true }).click();
    const after = await snapshot(page), original = after.groups.flatMap(g => g.layers).find(l => l.id === ids.top);
    const copy = after.groups.flatMap(g => g.layers).find(l => l.name === 'Blue image copy');
    assert.ok(copy && copy.id !== original.id);
    assert.deepEqual(copy.image, original.image);
    assert.equal(after.pixels[copy.id], after.pixels[original.id]);
    assert.equal(await page.evaluate(([a, b]) => { const s = window.__inkflo, art = s.ensureArt(s.book.pages[0]); return art.planes[a] === art.planes[b]; }, [ids.top, copy.id]), false);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.deepEqual((await snapshot(page)).groups, before.groups);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    assert.deepEqual((await snapshot(page)).groups, after.groups);
    await page.evaluate(id => { const s = window.__inkflo, p = s.book.pages[0]; s.editPage(p, 'Same-name fixture', ['groups'], () => {
      p.groups.flatMap(g => g.layers).find(l => l.id === id).name = 'Blue image';
    }); }, copy.id);
    const sameNames = await menu(page);
    assert.equal(await sameNames.getByRole('menuitemcheckbox', { name: /Pick layer: Blue image/ }).count(), 2);
    await sameNames.getByRole('menuitemcheckbox', { name: /Pick layer: Blue image.*#1$/ }).click();
    assert.equal(await page.getByRole('complementary', { name: 'Inspector' }).locator('.layer-select[aria-pressed="true"]').getAttribute('data-focus'), 'layer-' + ids.top);
    let contextual = await menu(page);
    await contextual.getByRole('menuitem', { name: 'More layer actions…', exact: true }).click();
    await page.getByRole('menu', { name: 'More layer actions…', exact: true }).getByRole('menuitem', { name: 'Rename layer: Blue image', exact: true }).click();
    const rename = page.getByRole('dialog', { name: 'Rename layer', exact: true });
    await rename.getByLabel('Name', { exact: true }).fill('Revised panel');
    await rename.getByRole('button', { name: 'Rename', exact: true }).click();
    assert.equal((await d.pageData()).groups.flatMap(g => g.layers).find(l => l.id === ids.top).name, 'Revised panel');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    contextual = await menu(page);
    await contextual.getByRole('menuitem', { name: 'More layer actions…', exact: true }).click();
    await page.getByRole('menu', { name: 'More layer actions…', exact: true }).getByRole('menuitem', { name: 'Hide layer: Blue image', exact: true }).click();
    assert.equal((await d.pageData()).groups.flatMap(g => g.layers).find(l => l.id === ids.top).visible, false);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.deepEqual(d.errors, []); await d.context.close();
  });

  it('previews and transfers painted layers between panels; undo, redo, reload and rebuild keep pixels and metadata together', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 }), page = d.page;
    const groups = await grid(page);
    let a = await point(page, .8, 1.1), b = await point(page, 1.8, 1.5);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 12 }); await page.mouse.up();
    const before = await snapshot(page), layer = before.groups.flatMap(g => g.layers).find(l => l.strokes.length);
    let actions = await menu(page, 1.3, 1.3);
    await actions.getByRole('menuitem', { name: 'Move layer to panel: Ink', exact: true }).click();
    let dialog = page.getByRole('dialog', { name: 'Move layer to panel', exact: true });
    await dialog.getByLabel('Destination panel or group').selectOption(groups[1]);
    assert.deepEqual(await snapshot(page), before);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await snapshot(page), before);
    actions = await menu(page, 1.3, 1.3);
    await actions.getByRole('menuitem', { name: 'Move layer to panel: Ink', exact: true }).click();
    dialog = page.getByRole('dialog', { name: 'Move layer to panel', exact: true });
    await dialog.getByLabel('Destination panel or group').selectOption(groups[1]);
    await dialog.locator('canvas').screenshot({ path: 'node_modules/.cache/layer-transfer-preview.png' });
    await dialog.getByRole('button', { name: 'Move layer', exact: true }).click();
    const moved = await snapshot(page);
    const destination = moved.groups.find(g => g.id === groups[1]);
    assert.equal(destination.layers[0].id, layer.id);
    assert.deepEqual(destination.layers[0].strokes, layer.strokes, 'captured brush channels remain intact');
    assert.equal(destination.layers[0].pixelTransforms.length, 1);
    assert.notEqual(moved.pixels[layer.id], before.pixels[layer.id]);
    await page.getByRole('button', { name: 'Undo', exact: true }).click(); assert.deepEqual(await snapshot(page), before);
    await page.getByRole('button', { name: 'Redo', exact: true }).click(); assert.deepEqual(await snapshot(page), moved);
    await saveReload(page); assert.deepEqual(await snapshot(page), moved);
    await page.getByRole('button', { name: 'Actions ▾', exact: true }).click();
    await page.getByRole('button', { name: /Rebuild from strokes/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Rebuild', exact: true }).click();
    await page.getByText(/Rebuilt in/).waitFor();
    assert.deepEqual(await snapshot(page), moved, 'existing replay reproduces the transferred pixels');
    await page.evaluate(id => { const s = window.__inkflo, p = s.book.pages[0]; s.editPage(p, 'Test fill dependency', ['groups'], () => {
      p.groups.flatMap(g => g.layers).find(l => l.id === id).fills.push({ at: { x: 4, y: 1 }, color: '#ff0000', gap: 0 });
    }); }, layer.id);
    await page.getByRole('complementary', { name: 'Inspector' }).getByRole('group', { name: 'Layer view', exact: true }).getByRole('button', { name: 'All layers', exact: true }).click();
    await page.getByRole('complementary', { name: 'Inspector' }).locator(`[data-focus="layer-${layer.id}"]`).click();
    await page.getByRole('complementary', { name: 'Inspector' }).getByRole('button', { name: 'Move to panel…', exact: true }).click();
    dialog = page.getByRole('dialog', { name: 'Move layer to panel', exact: true });
    await dialog.getByText(/replayable fills tied to panel reference lines/).waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Move layer', exact: true }).isDisabled(), true);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(d.errors, []); await d.context.close();
  });

  it('makes polygon and magic-wand selection reachable and applies a colour selection through existing transform history', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 2000 }), page = d.page;
    let a = await point(page, 1, 1.4), b = await point(page, 2.3, 1.4);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 16 }); await page.mouse.up();
    await choose(page, 'Polygon selection');
    for (const [x, y] of [[.8, 1.1], [2.6, 1.1], [2.6, 2]]) await click(page, x, y);
    await page.getByRole('button', { name: 'Close polygon', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Cancel', exact: true }).isEnabled(), true);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await choose(page, 'Magic wand (colour)');
    await click(page, 1.6, 1.4);
    await page.getByRole('button', { name: 'Transform selection', exact: true }).click();
    await page.keyboard.press('ArrowRight');
    await choose(page, 'Polygon selection');
    await page.getByText('Apply or cancel the current transform before choosing another layer or tool.', { exact: true }).waitFor();
    await page.keyboard.press('Enter');
    const layers = (await d.pageData()).groups.flatMap(g => g.layers), edit = layers.find(l => l.pixelTransforms?.length).pixelTransforms[0];
    assert.equal(edit.selection[0].shape.kind, 'colour');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.equal((await d.pageData()).groups.flatMap(g => g.layers).some(l => l.pixelTransforms?.length), false);
    assert.deepEqual(d.errors, []); await d.context.close();
  });

  it('saves and reorders built-in canvas quick actions on the device; cancellation creates no document edit', async () => {
    const d = await openDesk(browser, server.url, 'draw', { width: 1800 }), page = d.page;
    const original = await d.pageData();
    let actions = await menu(page);
    const firstFocus = await page.evaluate(() => document.activeElement.textContent);
    await page.keyboard.press('ArrowDown');
    assert.notEqual(await page.evaluate(() => document.activeElement.textContent), firstFocus, 'canvas menu supports keyboard arrows');
    await actions.getByRole('menuitem', { name: 'Customize quick actions…', exact: true }).click();
    let dialog = page.getByRole('dialog', { name: 'Canvas quick actions', exact: true });
    await dialog.getByLabel('Pencil', { exact: true }).uncheck();
    await dialog.getByLabel('Polygon selection', { exact: true }).check();
    while (await dialog.getByRole('button', { name: 'Move up Polygon selection', exact: true }).isEnabled()) await dialog.getByRole('button', { name: 'Move up Polygon selection', exact: true }).click();
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    actions = await menu(page);
    const labels = await actions.locator('[role="menuitem"]').allTextContents();
    assert.ok(labels.indexOf('Polygon selection') < labels.indexOf('Brush'));
    assert.ok(!labels.includes('Pencil'));
    await page.keyboard.press('Escape');
    assert.deepEqual(await d.pageData(), original);
    await saveReload(page);
    actions = await menu(page); assert.equal(await actions.getByRole('menuitem', { name: 'Polygon selection', exact: true }).count(), 1);
    await actions.getByRole('menuitem', { name: 'Customize quick actions…', exact: true }).click();
    dialog = page.getByRole('dialog', { name: 'Canvas quick actions', exact: true });
    await dialog.getByLabel('Polygon selection', { exact: true }).uncheck();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('inkflo.prefs.v1')).drawQuickActions[0]), 'polygon');
    assert.deepEqual(d.errors, []); await d.context.close();
  });
});
