// Accessibility: axe (WCAG 2.x A/AA) on every desk and on what each desk opens, plus a keyboard walk.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const STAGES = ['script', 'layout', 'draw', 'caption', 'print'];

/** Run axe on the page as it is now; returns "rule: target" lines. */
async function axeNow(page, { menus = false } = {}) {
  await page.evaluate(AXE);
  // behind an open menu, buttons count as "obscured": that rule is only meaningful on the closed desk
  const r = await page.evaluate(([tags, off]) => axe.run(document, { runOnly: { type: 'tag', values: tags }, rules: off ? { 'target-size': { enabled: false } } : {} }), [TAGS, menus]);
  return r.violations.flatMap((v) => v.nodes.map((n) => `${v.id} [${v.impact}]: ${n.target.join(' ')} :: ${(n.failureSummary || '').split('\n')[1] ?? ''}`));
}

/** The labels of the buttons that open something (menus, popovers, dialogs). */
const openers = (page) => page.evaluate(() => [...document.querySelectorAll('button[aria-haspopup], .chrome button')]
  .filter((b) => b.getClientRects().length && !b.disabled)
  .map((b, i) => { b.dataset.a11yIdx = String(i); return { i, name: (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 40) }; }));

/** Headings that jump more than one level down ("h2 > h4: text"). */
const headingOrder = (page) => page.evaluate(() => {
  let last = 0; const bad = [];
  for (const el of document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')) {
    if (!el.getClientRects().length) continue;
    const level = Number(el.getAttribute('aria-level') ?? el.tagName[1]);
    if (last && level > last + 1) bad.push(`h${last} > h${level}: ${el.textContent.trim().slice(0, 30)}`);
    last = level;
  }
  return bad;
});

describe('accessibility', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  for (const stage of STAGES) {
    it(`${stage} desk has no axe violations, closed or with each menu open`, async () => {
      const d = await openDesk(browser, server.url, stage);
      await d.page.emulateMedia({ reducedMotion: 'reduce' }); // no half-faded tooltips mid-scan
      const found = new Set((await axeNow(d.page)).map((s) => `${stage} (closed) ${s}`));
      for (const o of await openers(d.page)) {
        await d.page.evaluate((i) => document.querySelector(`[data-a11y-idx="${i}"]`)?.click(), o.i);
        await d.page.waitForTimeout(250);
        for (const s of await axeNow(d.page, { menus: true })) found.add(`${stage} > ${o.name} ${s}`);
        await d.page.keyboard.press('Escape');
        await d.page.waitForTimeout(150);
        // leave any dialog the Escape did not close
        await d.page.evaluate(() => document.querySelectorAll('[role="dialog"] button').forEach((b) => /^(Close|Cancel|Done)$/.test(b.textContent.trim()) && b.click()));
      }
      assert.deepEqual([...found], []);
      await d.context.close();
    });
  }

  for (const stage of STAGES) {
    it(`${stage} desk: Tab reaches controls that are visible, named and show focus`, async () => {
      const d = await openDesk(browser, server.url, stage);
      await d.page.evaluate(() => document.activeElement?.blur());
      const bad = [];
      const seen = new Set();
      for (let i = 0; i < 70; i++) {
        await d.page.keyboard.press('Tab');
        const f = await d.page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return null;
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow !== 'none');
          const name = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.getAttribute('placeholder') || [...(el.labels ?? [])].map((l) => l.textContent).join(' ') || '').trim();
          return { id: `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''}|${name.slice(0, 30)}`, visible: r.width > 0 && r.height > 0, onscreen: r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth, ring, named: !!name || el.tagName === 'CANVAS' };
        });
        if (!f) continue;
        if (seen.has(f.id) && i > 5) { /* wrapped around */ }
        seen.add(f.id);
        if (!f.visible || !f.onscreen) bad.push(`not visible: ${f.id}`);
        else if (!f.ring) bad.push(`no focus ring: ${f.id}`);
        if (!f.named) bad.push(`no name: ${f.id}`);
      }
      assert.ok(seen.size >= 8, `Tab should reach several controls on ${stage} (reached ${seen.size})`);
      assert.deepEqual([...new Set(bad)], []);
      await d.context.close();
    });
  }

  // (a native modal dialog hands focus to the browser's own UI at the end of its controls: that shows as <body>)
  it('the export dialog keeps focus inside, has a name, and Escape closes it', async () => {
    const d = await openDesk(browser, server.url, 'print');
    await d.press('Export');
    await d.page.waitForSelector('dialog[open], [role="dialog"]');
    const dlg = () => d.page.evaluate(() => { const m = document.querySelector('dialog[open], [role="dialog"]'); return m ? { named: !!(m.getAttribute('aria-label') || m.getAttribute('aria-labelledby')), inside: m.contains(document.activeElement) || document.activeElement === document.body } : null; });
    assert.equal((await dlg()).named, true, 'the dialog has an accessible name');
    for (let i = 0; i < 40; i++) {
      await d.page.keyboard.press('Tab');
      const s = await dlg();
      assert.ok(s?.inside, `focus left the dialog on Tab ${i + 1}`);
    }
    assert.deepEqual(await axeNow(d.page, { menus: true }), []);
    await d.page.keyboard.press('Escape');
    await d.page.waitForTimeout(300);
    assert.equal(await dlg(), null, 'Escape closes the dialog');
    await d.context.close();
  });

  it('the book view (page cards) has no axe violations, including the alt-text button', async () => {
    const d = await openDesk(browser, server.url, 'layout');
    await d.page.goto(server.url + '#book/' + d.ids[0]);
    await d.page.waitForSelector('.pagecard');
    await d.page.emulateMedia({ reducedMotion: 'reduce' });
    const names = await d.page.evaluate(() => [...document.querySelectorAll('.pagecard .acts button')].map((b) => b.getAttribute('aria-label')));
    assert.ok(names.some((n) => /^Alt text for page 1/.test(n)), `alt-text button present: ${names}`);
    assert.deepEqual(await axeNow(d.page), []);
    await d.context.close();
  });

  // ---- the checks a college reviewer does by hand ----
  for (const path of ['', 'ada/index.html', 'privacy/index.html', 'manual/index.html']) {
    for (const colorScheme of ['light', 'dark']) {
      it(`${path || 'home'} (${colorScheme}) has no axe violations and skips no heading level`, async () => {
        const context = await browser.newContext({ colorScheme, reducedMotion: 'reduce' });
        const page = await context.newPage();
        await page.goto(server.url + path);
        await page.waitForSelector('h1', { state: 'attached' });
        await page.waitForTimeout(500);
        assert.deepEqual(await axeNow(page), []);
        assert.deepEqual(await headingOrder(page), []);
        await context.close();
      });
    }
  }

  for (const stage of STAGES) {
    it(`${stage} desk: landmarks, title, headings, skip link, and nothing lost at 200% zoom or 320 px`, async () => {
      const d = await openDesk(browser, server.url, stage);
      assert.match(await d.page.title(), new RegExp(`^${stage}, page 1`, 'i'));
      assert.equal(await d.page.locator('h1').count(), 1);
      assert.equal(await d.page.locator('main, [role="main"]').count(), 1);
      assert.deepEqual(await headingOrder(d.page), []);
      await d.page.evaluate(() => document.activeElement?.blur());
      await d.page.keyboard.press('Tab');
      assert.equal(await d.page.evaluate(() => document.activeElement?.className), 'skip-link');
      await d.page.keyboard.press('Enter');
      assert.equal(await d.page.evaluate(() => document.activeElement?.getAttribute('role')), 'main');
      // a 1280 px window at 200% is 640 px wide, at 400% it is 320 px
      for (const [width, height] of [[640, 512], [320, 640]]) {
        await d.page.setViewportSize({ width, height });
        await d.page.waitForTimeout(300);
        const lost = await d.page.evaluate(() => [...document.querySelectorAll('.stagerail button')].filter((b) => b.getClientRects().length && b.getBoundingClientRect().right > innerWidth + 1).map((b) => b.textContent));
        assert.deepEqual(lost, [], `desk tabs at ${width} px`);
        assert.ok(await d.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `no sideways scroll at ${width} px`);
      }
      await d.context.close();
    });
  }

  it('single-key shortcuts can be turned off, and zoom keys can be given back to the browser', async () => {
    const d = await openDesk(browser, server.url, 'draw');
    const set = (patch) => d.page.evaluate((p) => {
      const k = 'inkflo.prefs.v1'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), ...p }));
    }, patch);
    await set({ singleKeys: false, browserZoom: true });
    await d.page.reload();
    await d.page.waitForSelector('canvas');
    await d.page.waitForTimeout(800);
    await d.page.keyboard.press('1');
    await d.page.waitForTimeout(200);
    assert.match(d.page.url(), /\/draw$/, 'the 1 key does not change desk');
    const prevented = await d.page.evaluate(() => { const e = new KeyboardEvent('keydown', { key: '=', code: 'Equal', ctrlKey: true, cancelable: true, bubbles: true }); document.body.dispatchEvent(e); return e.defaultPrevented; });
    assert.equal(prevented, false, 'Ctrl and + reach the browser');
    assert.equal(await d.zoomLabel(), '100% · 0°', 'and the canvas does not also zoom');
    await d.page.getByRole('button', { name: /^View/ }).first().click();
    await d.page.getByRole('menuitem', { name: /^Display settings/ }).click();
    await d.page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    assert.deepEqual(await axeNow(d.page, { menus: true }), [], 'the display menu in dark mode');
    const box = d.page.getByLabel('Single-key shortcuts');
    assert.equal(await box.isChecked(), false);
    await box.check();
    await d.page.keyboard.press('Escape');
    await d.page.evaluate(() => document.activeElement?.blur());
    await d.page.keyboard.press('1');
    await d.page.waitForTimeout(300);
    assert.match(d.page.url(), /\/script$/, 'back on, the 1 key opens Script');
    await d.context.close();
  });
});
