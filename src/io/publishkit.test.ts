import { describe, expect, it } from 'vitest';
import { checkSupportUrl, usableSupport } from '../doc/support';
import { buildKit, dataScript, pageAlt, type KitInput } from './publishkit';

const page = (byte: number) => ({ data: Uint8Array.of(byte, 2, 3), ext: 'webp', width: 1600, height: 2460, alt: `Page ${byte}.` });
const input = (over: Partial<KitInput> = {}): KitInput => ({
  title: 'Night <Shift> & "Co"',
  author: 'Ada',
  mode: 'pages',
  direction: 'ltr',
  pages: [page(1), page(2)],
  ...over,
});
const read = (files: { name: string; data: Uint8Array }[], name: string) => new TextDecoder().decode(files.find((f) => f.name === name)!.data);
const comicOf = (files: { name: string; data: Uint8Array }[]) => {
  const w: { COMIC?: { title: string; direction: string; pages: { file: string }[] } } = {};
  new Function('window', read(files, 'data/comic.js'))(w);
  return w.COMIC!;
};

describe('publish kit', () => {
  it('writes a site with relative, content-named files', () => {
    const files = buildKit(input());
    const names = files.map((f) => f.name);
    expect(names).toEqual(expect.arrayContaining(['index.html', 'data/comic.js', 'theme/theme.css', 'README-PUBLISH.md', 'UPDATE.md', '.nojekyll']));
    expect(names).not.toContain('support.html');
    const comic = comicOf(files);
    expect(comic.pages.map((p) => p.file)).toEqual(names.filter((n) => n.startsWith('assets/pages/')));
    expect(comic.pages[0]!.file).toMatch(/^assets\/pages\/001-[0-9a-f]{8}\.webp$/);
    // nothing points at the host root or another server
    expect(read(files, 'index.html')).not.toMatch(/(src|href)="(\/|https?:)/);
  });

  it('gives a changed page a new file name', () => {
    const before = comicOf(buildKit(input())).pages;
    const after = comicOf(buildKit(input({ pages: [page(1), page(9)] }))).pages;
    expect(after[0]!.file).toBe(before[0]!.file);
    expect(after[1]!.file).not.toBe(before[1]!.file);
  });

  it('escapes book text in HTML and in the data script', () => {
    const files = buildKit(input({ title: '</script><b>x</b>' }));
    expect(read(files, 'index.html')).not.toContain('</script><b>');
    expect(read(files, 'data/comic.js')).not.toContain('</script>');
    expect(comicOf(files).title).toBe('</script><b>x</b>');
    expect(dataScript('X', '<')).toContain('\\u003c');
  });

  it('keeps reading direction and refuses an empty book', () => {
    expect(comicOf(buildKit(input({ direction: 'rtl' }))).direction).toBe('rtl');
    expect(() => buildKit(input({ pages: [] }))).toThrow('at least one page');
  });

  it('adds the support page only for usable https links', () => {
    expect(checkSupportUrl('patreon.com/ada')).toEqual({ url: 'https://patreon.com/ada' });
    for (const bad of ['javascript:alert(1)', 'http://patreon.com/ada', 'data:text/html,x', 'nonsense', 'https://me:pw@example.com', '']) {
      expect(checkSupportUrl(bad)).toHaveProperty('error');
    }
    expect(usableSupport([{ kind: 'kofi', url: 'javascript:alert(1)' }])).toEqual([]);
    const files = buildKit(input({ support: [{ kind: 'kofi', url: 'https://ko-fi.com/ada' }] }));
    expect(read(files, 'support.html')).toContain('data/support.js');
    expect(read(files, 'data/support.js')).toContain('https://ko-fi.com/ada');
    expect(read(files, 'index.html')).toContain('href="support.html"');
  });

  it('describes a page by its number, title and lettering', () => {
    expect(pageAlt(2, 'Arrival', ['*Who* is\nthere?', '', 'KNOCK'])).toBe('Page 2: Arrival. Who is there? KNOCK');
    expect(pageAlt(1, undefined, [])).toBe('Page 1.');
    // what the art shows, as the author wrote it, comes before the lettering
    expect(pageAlt(2, 'Arrival', ['KNOCK'], 'A girl at a door at night')).toBe('Page 2: Arrival. A girl at a door at night. KNOCK');
    expect(pageAlt(2, undefined, [], '  Rain.  ')).toBe('Page 2. Rain.');
    expect(pageAlt(0, undefined, [], undefined, 'Front cover')).toBe('Front cover.');
  });

  it('ships scripts that parse', () => {
    const files = buildKit(input({ support: [{ kind: 'kofi', url: 'https://ko-fi.com/ada' }] }));
    for (const name of ['index.html', 'support.html']) {
      for (const [, body] of read(files, name).matchAll(/<script>([\s\S]*?)<\/script>/g)) expect(() => new Function(body!)).not.toThrow();
    }
  });
});
