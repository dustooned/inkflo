import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** Emit PDF.js support data locally so imports also work in the offline kit. */
export function pdfResources(): Plugin {
  return { name: 'pdf-import-resources', apply: 'build', generateBundle() {
    for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
      const root = join(process.cwd(), 'node_modules/pdfjs-dist', folder);
      for (const file of readdirSync(root, { withFileTypes: true })) if (file.isFile()) this.emitFile({ type: 'asset', fileName: `pdf-resources/${folder}/${file.name}`, source: readFileSync(join(root, file.name)) });
    }
  } };
}
