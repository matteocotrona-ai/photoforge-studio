// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { doCopy } from '../../src/state/editActions';
import { getState } from '../../src/state/useEditorStore';
import { addRectLayer, setupDoc } from '../helpers/editor';

describe('Copia da un livello ruotato', () => {
  it('copia i pixel come appaiono, con la rotazione applicata', () => {
    setupDoc(20, 20, 'rgba(0,0,0,0)');
    const l = addRectLayer('Metà', '#ff0000', { x: 0, y: 0, w: 10, h: 20 }, { rotation: Math.PI });
    getState().setActiveLayer(l.id);
    doCopy();
    const clip = getState().clipboard!;
    expect(clip.x).toBe(10);
    expect(clip.canvas.width).toBe(10);
  });
});

describe('bakeRotation', () => {
  it('una rotazione di 180° non allarga il livello', async () => {
    const { bakeRotation } = await import('../../src/engine/layerRender');
    setupDoc(20, 20);
    const l = getState().doc.layers[0];
    const b = bakeRotation({ ...l, rotation: Math.PI });
    expect([b.canvas.width, b.canvas.height, b.x, b.y]).toEqual([20, 20, l.x, l.y]);
  });
});
