// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { flattenImage, mergeDown } from '../../src/state/mergeActions';
import { getState } from '../../src/state/useEditorStore';
import { addRectLayer, halfMask, layerById, rgbaAt, setupDoc } from '../helpers/editor';

const FULL = { x: 0, y: 0, w: 20, h: 20 };

describe('Unisci sotto', () => {
  it('rifiuta se il livello superiore è nascosto', () => {
    const base = setupDoc(20, 20, '#ffffff');
    const top = addRectLayer('Sopra', '#ff0000', FULL, { visible: false });
    const n = getState().history.length;
    mergeDown(top.id);
    expect(getState().history.length).toBe(n);
    expect(rgbaAt(layerById(base.id).canvas, 5, 5)).toEqual([255, 255, 255, 255]);
    expect(getState().toasts.some((t) => t.action?.label === 'Mostra')).toBe(true);
  });

  it('incorpora prima la maschera del livello inferiore', () => {
    const base = setupDoc(20, 20, '#ffffff');
    getState().updateLayer(base.id, { mask: halfMask(20, 20), maskEnabled: true });
    const top = addRectLayer('Sopra', '#ff0000', FULL);
    mergeDown(top.id);
    const merged = layerById(base.id);
    expect(merged.mask).toBeNull();
    expect(rgbaAt(merged.canvas, 5, 5)).toEqual([255, 0, 0, 255]);
  });

  it('rispetta la maschera di ritaglio del livello superiore', () => {
    const base = setupDoc(20, 20, '#ffffff');
    getState().updateLayer(base.id, { canvas: addRectLayer('tmp', '#000000', { x: 0, y: 0, w: 10, h: 20 }).canvas });
    getState().patchDoc({ layers: getState().doc.layers.filter((l) => l.name !== 'tmp') });
    const top = addRectLayer('Foto', '#ff0000', FULL, { clipped: true });
    mergeDown(top.id);
    const merged = layerById(base.id);
    expect(rgbaAt(merged.canvas, 5, 5)).toEqual([255, 0, 0, 255]);
    expect(rgbaAt(merged.canvas, 15, 5)[3]).toBe(0);
  });
});

describe('Unisci immagine', () => {
  it('produce lo stesso risultato visibile con le maschere di ritaglio', () => {
    const base = setupDoc(20, 20, '#ffffff');
    getState().updateLayer(base.id, { canvas: addRectLayer('tmp', '#000000', { x: 0, y: 0, w: 10, h: 20 }).canvas });
    getState().patchDoc({ layers: getState().doc.layers.filter((l) => l.name !== 'tmp') });
    addRectLayer('Foto', '#ff0000', FULL, { clipped: true });
    flattenImage();
    const flat = getState().doc.layers;
    expect(flat.length).toBe(1);
    expect(rgbaAt(flat[0].canvas, 5, 5)).toEqual([255, 0, 0, 255]);
    expect(rgbaAt(flat[0].canvas, 15, 5)).toEqual([255, 255, 255, 255]);
  });
});
