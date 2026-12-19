import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { after, before, it } from 'node:test';
import { chromium, openDesk, startServer } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); server?.stop(); });

const picked = (dialog) => dialog.locator('[role="radio"][aria-checked="true"]').getAttribute('data-export-kind');
const pick = async (dialog, kind) => {
  const card = dialog.locator(`[data-export-kind="${kind}"]`);
  if (!(await card.isVisible())) await dialog.getByText('More ways to export').click();
  await card.click();
};

const openExport = (page, start = 'files') => page.evaluate(async (start) => {
  const { openExport } = await import('/src/ui/exportdialog.ts');
  openExport(window.__inkflo, start, { page: 2 });
}, start);

it('defaults to Easy, keeps ranges and resolution across modes, and remembers the mode', async () => {
  const d = await openDesk(browser, server.url, 'draw');
  await d.page.evaluate(() => { window.__inkflo.addPage(); window.__inkflo.addPage(); });
  await openExport(d.page);
  const dialog = d.page.getByRole('dialog');
  assert.equal(await dialog.getByRole('button', { name: 'Easy', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await picked(dialog), 'pdf');
  assert.equal(await dialog.getByRole('radiogroup', { name: 'Export as' }).count(), 1);
  assert.equal(await dialog.getByLabel('Resolution', { exact: true }).count(), 0);
  assert.equal(await dialog.getByRole('button', { name: 'Print it', exact: true }).count(), 0);
  await dialog.getByLabel('Pages', { exact: true }).selectOption('current');
  await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
  assert.equal(await dialog.getByLabel('First page', { exact: true }).inputValue(), '2');
  assert.equal(await dialog.getByLabel('Last page', { exact: true }).inputValue(), '2');
  await dialog.getByLabel('Resolution', { exact: true }).selectOption('150');
  await dialog.getByLabel('Last page', { exact: true }).fill('3');
  await dialog.getByLabel('Last page', { exact: true }).press('Tab');
  await dialog.getByRole('button', { name: 'Easy', exact: true }).click();
  assert.equal(await dialog.getByLabel('Pages', { exact: true }).inputValue(), 'custom');
  await dialog.getByText(/2 pages · 150 dpi/).waitFor();
  const download = d.page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download PDF', exact: true }).click();
  assert.match((await download).suggestedFilename(), /pages-2-3\.pdf$/);
  await dialog.getByText(/Saved to your downloads/).waitFor();
  await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await openExport(d.page);
  assert.equal(await dialog.getByRole('button', { name: 'Advanced', exact: true }).getAttribute('aria-pressed'), 'true');
  await dialog.getByRole('button', { name: 'Easy', exact: true }).click();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await openExport(d.page, 'apps');
  assert.equal(await picked(dialog), 'drawing');
  assert.equal(await dialog.getByLabel('Pages', { exact: true }).inputValue(), 'current');
  assert.deepEqual(d.errors, []);
  await d.context.close();
});

it('offers the common export jobs, keeps downloads stable while busy, and fits a phone', async () => {
  const d = await openDesk(browser, server.url, 'draw');
  await d.page.evaluate(() => window.__inkflo.addPage());
  await openExport(d.page);
  const dialog = d.page.getByRole('dialog');
  const choices = {
    pdf: 'Download PDF', image: 'Download image', print: 'Download print PDF',
    drawing: 'Download layered PSD', publishing: 'Download publishing ZIP',
    scroll: 'Download scrolling comic', website: 'Download website',
    cbz: 'Download comic archive', backup: 'Download editable book',
  };
  for (const [value, label] of Object.entries(choices)) {
    await pick(dialog, value);
    assert.equal(await picked(dialog), value);
    assert.equal(await dialog.getByRole('button', { name: label, exact: true }).count(), 1);
  }
  // Delay saving so the controls must stay locked during the actual asynchronous export.
  await d.page.evaluate(() => {
    const saver = window.__inkflo.saver, flush = saver.flush.bind(saver);
    saver.flush = async () => { await new Promise((resolve) => { window.releaseExport = resolve; }); await flush(); };
  });
  const download = d.page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download editable book', exact: true }).click();
  assert.equal(await dialog.locator('[data-export-kind="pdf"]').isDisabled(), true);
  assert.equal(await dialog.getByRole('button', { name: 'Advanced', exact: true }).isDisabled(), true);
  await d.page.evaluate(() => window.releaseExport());
  assert.match((await download).suggestedFilename(), /\.inkflo$/);
  await dialog.getByText(/Saved to your downloads/).first().waitFor();
  await dialog.getByRole('button', { name: 'Export something else' }).click();
  assert.equal(await dialog.locator('[data-export-kind="pdf"]').isEnabled(), true);
  // Capture the real layout for visual inspection, outside source control.
  await pick(dialog, 'publishing');
  await mkdir(resolve('node_modules/.cache'), { recursive: true });
  await d.page.screenshot({ path: resolve('node_modules/.cache/export-easy-desktop.png') });
  await d.page.setViewportSize({ width: 390, height: 844 });
  const bounds = await dialog.boundingBox();
  const button = await dialog.getByRole('button', { name: 'Download publishing ZIP', exact: true }).boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390);
  assert.ok(button.x >= 0 && button.x + button.width <= 390);
  const overflow = await dialog.evaluate((el) => el.scrollWidth > el.clientWidth);
  assert.equal(overflow, false);
  await d.page.screenshot({ path: resolve('node_modules/.cache/export-easy-phone.png') });
  assert.deepEqual(d.errors, []);
  await d.context.close();
});

it('a destination picks the export, the check list shows what to look at, and Ready says what to do next', async () => {
  const d = await openDesk(browser, server.url, 'draw');
  await openExport(d.page);
  const dialog = d.page.getByRole('dialog');
  await dialog.getByLabel('Where is it going?').selectOption('booklet');
  assert.equal(await picked(dialog), 'print');
  assert.equal(await dialog.getByLabel('Print for', { exact: true }).inputValue(), 'booklet');
  // an empty page: the check list names it
  const checks = dialog.getByRole('region', { name: 'Before you export' });
  assert.match(await checks.textContent(), /Page 1: No ink on this page yet/);
  // choosing a card that doesn't fit clears the destination
  await pick(dialog, 'backup');
  assert.equal(await dialog.getByLabel('Where is it going?').inputValue(), 'none');
  assert.match(await checks.textContent(), /Everything in the book is included/);
  const download = d.page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download editable book' }).click();
  assert.match((await download).suggestedFilename(), /\.inkflo$/);
  const ready = dialog.getByRole('region', { name: /Ready/ });
  await ready.waitFor();
  assert.match(await ready.textContent(), /Inkflo book saved to your downloads/);
  assert.match(await ready.textContent(), /Import \.inkflo/);
  await dialog.getByRole('button', { name: 'Export something else' }).click();
  assert.equal(await picked(dialog), 'backup');
  // the destination is remembered for this book
  await dialog.getByLabel('Where is it going?').selectOption('social');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await openExport(d.page);
  assert.equal(await d.page.getByRole('dialog').getByLabel('Where is it going?').inputValue(), 'social');
  assert.deepEqual(d.errors, []);
  await d.context.close();
});
