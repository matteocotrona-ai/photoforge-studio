// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createCanvas, ctx2d } from '../../src/engine/canvasUtils';
import { limitCanvasSize, MAX_SIDE, openFiles } from '../../src/io/imageIO';
import { getState } from '../../src/state/useEditorStore';
import { setupDoc } from '../helpers/editor';

function pngFile(name: string, w: number, h: number): File {
  const c = createCanvas(w, h);
  ctx2d(c).fillRect(0, 0, w, h);
  const b64 = c.toDataURL('image/png').split(',')[1];
  const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  return new File([bytes], name, { type: 'image/png' });
}

describe('importazione immagini', () => {
  it('le immagini oltre il limite vengono ridimensionate con un avviso', () => {
    setupDoc();
    const out = limitCanvasSize(createCanvas(MAX_SIDE + 1808, 100), 'enorme.png');
    expect(out.width).toBe(MAX_SIDE);
    expect(out.height).toBe(82);
    expect(getState().toasts.some((t) => t.message.includes(`${MAX_SIDE} px`))).toBe(true);
  });

  it('le immagini entro il limite restano intatte', () => {
    const c = createCanvas(100, 50);
    expect(limitCanvasSize(c, 'x.png')).toBe(c);
  });

  it('aprire più immagini insieme: la prima è il documento, le altre livelli', async () => {
    setupDoc();
    await openFiles([pngFile('a.png', 30, 20), pngFile('b.png', 10, 10), pngFile('c.png', 8, 8)], 'open');
    const d = getState().doc;
    expect(d.name).toBe('a');
    expect(d.layers.map((l) => l.name)).toEqual(['Sfondo', 'b', 'c']);
  });

  it('trascinare un progetto .json su un documento aperto non lo sostituisce senza conferma', async () => {
    setupDoc();
    const before = getState().doc.id;
    await openFiles([new File(['{}'], 'vecchio.json', { type: 'application/json' })], 'layer');
    expect(getState().doc.id).toBe(before);
    expect(getState().toasts.some((t) => t.action?.label === 'Apri progetto')).toBe(true);
  });
});
