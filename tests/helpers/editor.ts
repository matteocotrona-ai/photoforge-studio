import { createCanvas, ctx2d } from '../../src/engine/canvasUtils';
import { createDocument, createLayer } from '../../src/state/docFactory';
import { getState } from '../../src/state/useEditorStore';
import type { Layer } from '../../src/types/document';

/** Carica un documento w×h con un solo livello raster riempito di `color`; ritorna il livello. */
export function setupDoc(w = 20, h = 20, color = '#ff0000'): Layer {
  const doc = createDocument('Test', w, h, 'srgb', '#ffffff');
  const canvas = createCanvas(w, h);
  const ctx = ctx2d(canvas);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  const layer = createLayer('raster', 'Livello 1', canvas, { artboardId: doc.artboards[0].id });
  doc.layers = [layer];
  getState().loadDocument(doc, 'Test');
  return layer;
}

/** Maschera che nasconde la metà sinistra (alpha 0) e mostra la destra (alpha 255). */
export function halfMask(w: number, h: number): HTMLCanvasElement {
  const m = createCanvas(w, h);
  const ctx = ctx2d(m);
  ctx.fillStyle = '#fff';
  ctx.fillRect(w / 2, 0, w / 2, h);
  return m;
}

export function alphaAt(c: HTMLCanvasElement, x: number, y: number): number {
  return ctx2d(c).getImageData(x, y, 1, 1).data[3];
}

export function layerById(id: string): Layer {
  const l = getState().doc.layers.find((x) => x.id === id);
  if (!l) throw new Error(`livello ${id} assente`);
  return l;
}
