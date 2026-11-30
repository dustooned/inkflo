import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import { makeCanvas } from './canvasops';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Local bytes only. Worker, fonts, CMaps, profiles and decoders are bundled with the app. */
export async function openPdf(bytes: Uint8Array, password: string, signal: AbortSignal): Promise<PDFDocumentProxy> {
  const root = new URL(import.meta.env.DEV ? 'node_modules/pdfjs-dist/' : 'pdf-resources/', document.baseURI).href;
  const task = getDocument({ data: bytes, password, cMapUrl: root + 'cmaps/', cMapPacked: true, standardFontDataUrl: root + 'standard_fonts/', wasmUrl: root + 'wasm/', iccUrl: root + 'iccs/', stopAtErrors: true, enableXfa: false });
  const abort = () => { void task.destroy(); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    const pdf = await task.promise;
    if (signal.aborted) { await task.destroy(); throw new DOMException('Import cancelled', 'AbortError'); }
    return pdf;
  } catch (e) {
    await task.destroy();
    if ((e as Error).name === 'PasswordException') throw new Error('This PDF needs a password, or the password is incorrect. Enter its password and choose Read files again.');
    throw e;
  } finally { signal.removeEventListener('abort', abort); }
}

export async function pdfBitmap(pdf: PDFDocumentProxy, index: number, width: number, height: number, signal: AbortSignal): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(index + 1), base = page.getViewport({ scale: 1 });
  const scale = Math.min(width / base.width, height / base.height);
  const viewport = page.getViewport({ scale });
  const canvas = makeCanvas(Math.max(1, Math.round(viewport.width)), Math.max(1, Math.round(viewport.height)));
  const task = page.render({ canvas, viewport, intent: 'print', background: '#ffffff' });
  const abort = () => task.cancel(); signal.addEventListener('abort', abort, { once: true });
  try { if (signal.aborted) task.cancel(); await task.promise; return canvas; }
  catch (e) { canvas.width = canvas.height = 0; throw e; }
  finally { signal.removeEventListener('abort', abort); page.cleanup(); }
}
