// @vitest-environment jsdom
import type { Psd } from 'ag-psd';
import { describe, expect, it } from 'vitest';
import { createCanvas, ctx2d } from '../../src/engine/canvasUtils';
import { documentToPsd, psdToDocument } from '../../src/io/psdIO';
import { getState } from '../../src/state/useEditorStore';
import { halfMask, setupDoc } from '../helpers/editor';

function solid(w: number, h: number, color = '#00ff00'): HTMLCanvasElement {
  const c = createCanvas(w, h);
  const ctx = ctx2d(c);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  return c;
}

describe('import PSD', () => {
  it('i livelli dentro una tavola nascosta restano nascosti', () => {
    const psd: Psd = {
      width: 50,
      height: 50,
      children: [
        {
          name: 'Tavola 1',
          hidden: true,
          artboard: { rect: { left: 0, top: 0, right: 50, bottom: 50 } },
          children: [{ name: 'Foto', left: 0, top: 0, canvas: solid(10, 10) }],
        },
      ],
    };
    const { doc } = psdToDocument(psd, 'x.psd');
    expect(doc.layers.find((l) => l.name === 'Foto')?.visible).toBe(false);
  });

  it('i livelli di regolazione senza pixel non diventano livelli vuoti e vengono contati', () => {
    const psd: Psd = {
      width: 20,
      height: 20,
      children: [
        { name: 'Foto', left: 0, top: 0, canvas: solid(20, 20) },
        { name: 'Curve 1', adjustment: { type: 'curves' } },
      ],
    };
    const { doc, skipped } = psdToDocument(psd, 'x.psd');
    expect(doc.layers.map((l) => l.name)).toEqual(['Foto']);
    expect(skipped).toEqual(['Curve 1']);
  });
});

describe('export PSD', () => {
  it('la maschera di un livello ruotato viene esportata ruotata come i pixel', () => {
    const layer = setupDoc(20, 10);
    getState().updateLayer(layer.id, { rotation: Math.PI / 2, mask: halfMask(20, 10), maskEnabled: true });
    const psd = documentToPsd(getState().doc);
    const out = psd.children?.[0];
    expect(out?.mask?.canvas?.width).toBe(out?.canvas?.width);
    expect(out?.mask?.canvas?.height).toBe(out?.canvas?.height);
    expect(out?.mask?.left).toBe(out?.left);
    expect(out?.mask?.top).toBe(out?.top);
  });
});
