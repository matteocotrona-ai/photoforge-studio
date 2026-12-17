import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

/**
 * Carica in Node lo stesso motore di elaborazione dell'editor (src/engine), così regolazioni,
 * simulazione CMYK e rimozione sfondo danno risultati identici a quelli dell'app.
 * I sorgenti TypeScript vengono impacchettati al volo con esbuild (nessun passo di build separato).
 */

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const ENTRY = `
export { applyFiltersToImageData, isDefaultFilters } from './src/engine/filters';
export { applySoftProof } from './src/engine/colorManagement';
export { removeBackgroundLocal } from './src/engine/backgroundRemoval';
export { DEFAULT_FILTERS } from './src/types/document';
`;

/** ImageData minimale per Node: il motore usa solo data, width e height. */
class NodeImageData {
  constructor(a, b, c) {
    if (typeof a === 'number') {
      this.width = a;
      this.height = b;
      this.data = new Uint8ClampedArray(a * b * 4);
    } else {
      this.data = a;
      this.width = b;
      this.height = c ?? a.length / 4 / b;
    }
  }
}

let cached = null;

export async function loadEngine() {
  if (cached) return cached;
  if (typeof globalThis.ImageData === 'undefined') globalThis.ImageData = NodeImageData;
  const result = await build({
    stdin: { contents: ENTRY, resolveDir: ROOT, loader: 'ts', sourcefile: 'engine-entry.ts' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node18',
    // il modello AI gira solo nel browser: nella CLI si usa sempre il motore locale
    external: ['@imgly/background-removal'],
    logLevel: 'silent',
  });
  const code = result.outputFiles[0].text;
  cached = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  return cached;
}

export function makeImageData(data, width, height) {
  return new globalThis.ImageData(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width, height);
}
