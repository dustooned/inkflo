// The Publish Kit: download a website from the Export center, then read it the two ways it must
// work: opened from disk, and served from a sub-folder (GitHub Pages' /repo-name/).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, describe, it } from 'node:test';
import { BlobReader, Uint8ArrayWriter, ZipReader, configure } from '@zip.js/zip.js';
import { chromium, openDesk, startServer } from './harness.mjs';

configure({ useWebWorkers: false });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };

describe('publish kit website', () => {
  let server, browser, dir, host, hosted;

  before(async () => {
    server = await startServer();
    browser = await chromium.launch();
    dir = await mkdtemp(join(tmpdir(), 'inkflo-site-'));

    const d = await openDesk(browser, server.url, 'script');
    await d.page.evaluate(async () => {
      const studio = window.__inkflo;
      studio.addPage();
      studio.addPage();
      const { openExport } = await import('/src/ui/exportdialog.ts');
      openExport(studio, 'web');
    });
    const dialog = d.page.locator('dialog.exportcenter');
    await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
    await dialog.getByText('Support links (optional)').click();
    await dialog.getByLabel('Ko-fi address').fill('ko-fi.com/ada');
    await dialog.getByLabel('Ko-fi address').press('Tab');
    const [download] = await Promise.all([d.page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download website' }).click()]);
    assert.match(download.suggestedFilename(), /-website\.zip$/);
    const zip = new ZipReader(new BlobReader(new Blob([await readFile(await download.path())])));
    for (const entry of await zip.getEntries()) {
      const file = join(dir, entry.filename);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, await entry.getData(new Uint8ArrayWriter()));
    }
    await zip.close();
    assert.deepEqual(d.errors, []);
    await d.context.close();

    host = createServer(async (req, res) => {
      const path = new URL(req.url, 'http://x').pathname;
      try {
        if (!path.startsWith('/my-comic/')) throw new Error('outside the site');
        const name = path.slice('/my-comic/'.length) || 'index.html';
        const body = await readFile(join(dir, name));
        res.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise((r) => host.listen(0, '127.0.0.1', r));
    hosted = `http://127.0.0.1:${host.address().port}/my-comic/`;
  });

  after(async () => {
    await browser?.close();
    server?.stop();
    host?.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  const open = async (url, options) => {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) errors.push(m.text()); });
    await page.goto(url);
    return { page, context, errors };
  };
  const loaded = (page) => page.waitForFunction(() => [...document.images].length && document.images[0].complete && document.images[0].naturalWidth > 0);
  const counter = (page) => page.locator('#counter').textContent();
  const local = () => pathToFileURL(join(dir, 'index.html')).href;

  for (const [where, url] of [['from disk', () => local()], ['from a sub-folder', () => hosted]]) {
    it(`reads ${where}: turns pages, links to a page and offers support`, async () => {
      const s = await open(url());
      await loaded(s.page);
      assert.equal(await counter(s.page), '1 / 3');
      assert.equal(await s.page.locator('#left').isDisabled(), true);
      await s.page.keyboard.press('ArrowRight');
      assert.equal(await counter(s.page), '2 / 3');
      await s.page.locator('#right').click();
      assert.equal(await counter(s.page), '3 / 3');
      assert.match(s.page.url(), /#p=3$/);
      await s.page.reload();
      await loaded(s.page);
      assert.equal(await counter(s.page), '3 / 3');
      await s.page.getByRole('link', { name: 'Support this comic' }).click();
      assert.equal(await s.page.locator('a.card').getAttribute('href'), 'https://ko-fi.com/ada');
      assert.deepEqual(s.errors, []);
      await s.context.close();
    });
  }

  it('fits a phone without sideways scrolling', async () => {
    const s = await open(local(), { viewport: { width: 375, height: 740 } });
    await loaded(s.page);
    assert.equal(await s.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await s.context.close();
  });

  it('follows a hand-edited data file: right to left, then scrolling', async () => {
    const file = join(dir, 'data', 'comic.js');
    const original = await readFile(file, 'utf8');
    try {
      await writeFile(file, original.replace('"direction": "ltr"', '"direction": "rtl"'));
      const rtl = await open(local());
      await loaded(rtl.page);
      await rtl.page.keyboard.press('ArrowLeft');
      assert.equal(await counter(rtl.page), '2 / 3');
      await rtl.context.close();

      await writeFile(file, original.replace('"mode": "pages"', '"mode": "scroll"'));
      const scroll = await open(local(), { viewport: { width: 375, height: 740 } });
      await loaded(scroll.page);
      assert.equal(await scroll.page.locator('#reader img').count(), 3);
      assert.equal(await scroll.page.locator('nav').isVisible(), false);
      assert.deepEqual(scroll.errors, []);
      await scroll.context.close();
    } finally {
      await writeFile(file, original);
    }
  });
});
