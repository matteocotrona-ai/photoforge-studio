// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { rasterizeLayer } from '../../src/state/mergeActions';
import { getState } from '../../src/state/useEditorStore';
import { alphaAt, halfMask, layerById, setupDoc } from '../helpers/editor';

describe('Rasterizza livello ruotato con maschera', () => {
  it('ruota anche la maschera invece di eliminarla', () => {
    const layer = setupDoc(40, 40);
    getState().updateLayer(layer.id, { mask: halfMask(40, 40), maskEnabled: true, editingMask: true, rotation: Math.PI });
    rasterizeLayer(layer.id);
    const r = layerById(layer.id);
    expect(r.rotation).toBe(0);
    expect(r.mask).not.toBeNull();
    expect(r.mask!.width).toBe(r.canvas.width);
    // ruotata di 180°: la metà nascosta passa a destra
    expect(alphaAt(r.mask!, 30 - (r.x - layer.x), 20)).toBe(0);
    expect(alphaAt(r.mask!, 10 - (r.x - layer.x), 20)).toBe(255);
    expect(r.editingMask).toBe(true);
  });
});
