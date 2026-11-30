// The Script cards: write a page from empty, one panel and one line at a time, then lay it out.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { chromium, openDesk, settle, startServer } from './harness.mjs';

describe('script cards', () => {
  let server, browser;
  before(async () => { server = await startServer(); browser = await chromium.launch(); });
  after(async () => { await browser?.close(); server?.stop(); });

  const book = (d) => d.page.evaluate(() => window.__inkflo.book.pages.map((p) => ({ cuts: p.cuts.length, beats: p.beats.map((b) => ({ desc: b.desc, lines: b.lines })) })));

  it('writes a page from empty with a type, speaker and words per line', async () => {
    const d = await openDesk(browser, server.url, 'script');
    const { page } = d;
    await page.getByText('Write this page one panel at a time').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Send to Layout →' }).isDisabled(), true);
    await page.getByText('Add a panel first.').waitFor();

    await page.getByRole('button', { name: 'Add the first panel' }).click();
    // the new panel's first field has focus, and tabbing on keeps what was typed
    await page.keyboard.type('A door at midnight.');
    await page.keyboard.press('Tab');
    await page.getByRole('button', { name: 'Add speech to panel 1' }).click();
    await page.keyboard.type('José');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Who is there?');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Mina');
    await page.getByLabel('Panel 1, line 2 type').selectOption('whisper');
    await page.getByLabel('Panel 1, line 2 words').fill('Me.');
    await page.getByLabel('Panel 1, line 2 words').press('Tab');
    await page.getByRole('button', { name: 'Add sound effect to panel 1' }).click();
    assert.equal(await page.getByLabel('Panel 1, line 3 speaker').isHidden(), true);
    await page.keyboard.type('KNOCK');
    await page.keyboard.press('Tab');
    await page.getByText('Splits this page into 1 panel.').waitFor();
    assert.deepEqual((await book(d))[0].beats, [{ desc: 'A door at midnight.', lines: ['José: Who is there?', 'Mina (whisper): Me.', 'SFX: KNOCK'] }]);

    // a name that cannot be written is explained, and the line is left as it was
    await page.getByLabel('Panel 1, line 2 speaker').fill('2B');
    await page.getByLabel('Panel 1, line 2 speaker').press('Tab');
    await page.getByRole('alert').filter({ hasText: 'Start the name with a letter' }).waitFor();
    assert.equal((await book(d))[0].beats[0].lines[1], 'Mina (whisper): Me.');
    await page.getByLabel('Panel 1, line 2 speaker').fill('Mina');
    await page.getByLabel('Panel 1, line 2 speaker').press('Tab');

    await page.getByRole('button', { name: 'Remove Panel 1, line 3' }).click();
    assert.equal((await book(d))[0].beats[0].lines.length, 2);
    await page.evaluate(() => window.__inkflo.undo());
    await page.getByLabel('Panel 1, line 3 words').waitFor();
    assert.equal(await page.getByLabel('Panel 1, line 3 words').inputValue(), 'KNOCK');

    // the same text in "Type as text"
    await page.getByRole('button', { name: 'Type as text' }).click();
    assert.equal(await page.getByLabel('Script as code').inputValue(), 'PANEL 1: A door at midnight.\nJosé: Who is there?\nMina (whisper): Me.\nSFX: KNOCK');
    await page.getByRole('button', { name: 'Cards', exact: true }).click();

    // an unfinished line survives a reload
    await page.getByRole('button', { name: 'Add speech to panel 1' }).click();
    await settle(page);
    await page.reload();
    await page.getByLabel('Panel 1, line 4 words').waitFor();
    assert.equal((await book(d))[0].beats[0].lines.length, 4);
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('lists the pages, adds one, and lays a page out', async () => {
    const d = await openDesk(browser, server.url, 'script');
    const { page } = d;
    const list = page.getByRole('navigation', { name: 'Pages in this script' });
    await page.getByRole('button', { name: 'Add the first panel' }).click();
    await page.keyboard.type('Rooftop.');
    await page.keyboard.press('Tab');
    await page.getByRole('button', { name: '+ Add panel 2' }).click();
    await page.keyboard.type('Street.');
    await page.keyboard.press('Tab');
    await list.getByRole('button', { name: '+ Add page' }).click();
    await page.getByRole('heading', { name: 'Page 2 script' }).waitFor();
    assert.equal(await list.getByRole('link').count(), 2);
    await list.getByRole('link', { name: /Page 1/ }).click();
    await page.getByRole('heading', { name: 'Page 1 script' }).waitFor();
    await page.getByText('Splits this page into 2 panels.').waitFor();
    await page.getByRole('button', { name: 'Send to Layout →' }).click();
    await page.waitForURL(/\/layout$/);
    assert.ok((await book(d))[0].cuts > 0);
    await page.goto(page.url().replace(/layout$/, 'script'));
    await page.getByText('This page already has 2 panels.').waitFor();
    await page.getByRole('button', { name: 'Open Layout →' }).waitFor();
    assert.deepEqual(d.errors, []);
    await d.context.close();
  });

  it('fits a phone without sideways scrolling', async () => {
    const d = await openDesk(browser, server.url, 'script', { width: 390 });
    await d.page.getByRole('button', { name: 'Add the first panel' }).click();
    await d.page.getByRole('button', { name: 'Add speech to panel 1' }).click();
    const wide = await d.page.evaluate(() => [...document.querySelectorAll('.pane *')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className || e.tagName));
    assert.deepEqual(wide, []);
    await d.context.close();
  });
});
