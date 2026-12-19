import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { PdfDoc, PdfPage } from './pdf';

const deflate = async (b: Uint8Array) => new Uint8Array(deflateSync(b));
const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

describe('pdf accessibility', () => {
  it('always carries a language and asks viewers to show the title', async () => {
    const doc = new PdfDoc(deflate, 'My Book');
    doc.addPage(new PdfPage(100, 100));
    const out = text(await doc.build());
    expect(out).toContain('/Lang (en-US)');
    expect(out).toContain('/DisplayDocTitle true');
    expect(out).not.toContain('/StructTreeRoot'); // nothing tagged, so no structure to claim
  });

  it('tags an image with alt text as a figure in a structure tree', async () => {
    const doc = new PdfDoc(deflate, 'My Book', '', '', 'fr-CA');
    const img = await doc.addImage(new Uint8Array(4).fill(255), 1, 1);
    doc.addPage(new PdfPage(100, 100).image(img, 0, 0, 100, 100, false, 'Page 1: a cat on a roof (miaou)'));
    doc.addPage(new PdfPage(100, 100)); // a page with no figures
    const out = text(await doc.build());
    expect(out).toContain('/Lang (fr-CA)');
    expect(out).toContain('/MarkInfo << /Marked true >>');
    expect(out).toContain('/StructTreeRoot');
    expect(out).toContain('/S /Figure');
    expect(out).toContain('/Alt (Page 1: a cat on a roof \\(miaou\\)'+')');
    expect(out).toContain('/StructParents 0');
    expect(out).toContain('/Tabs /S');
    expect(out.match(/\/StructParents/g)).toHaveLength(1);
  });

  it('marks the figure and everything else in the content stream', () => {
    const page = new PdfPage(100, 100).image({ name: 'Im1', w: 1, h: 1 }, 0, 0, 10, 10, false, 'Art').text('Hi', 5, 5).cropMarks(10, 10, 80, 80, 2);
    expect(page.content).toContain('/Figure << /MCID 0 >> BDC');
    expect(page.content).toContain('/Artifact BDC');
    expect(page.content.match(/BDC/g)!.length).toBe(page.content.match(/EMC/g)!.length);
  });

  it('leaves a page with no alt text exactly as before', () => {
    const page = new PdfPage(100, 100).image({ name: 'Im1', w: 1, h: 1 }, 0, 0, 10, 10).text('Hi', 5, 5);
    expect(page.content).not.toContain('BDC');
  });

  it('keeps non-Latin alt text readable (UTF-16)', async () => {
    const doc = new PdfDoc(deflate, 'T');
    const img = await doc.addImage(new Uint8Array(4).fill(255), 1, 1);
    doc.addPage(new PdfPage(100, 100).image(img, 0, 0, 100, 100, false, '猫'));
    expect(text(await doc.build())).toContain('/Alt <FEFF732b>');
  });
});
