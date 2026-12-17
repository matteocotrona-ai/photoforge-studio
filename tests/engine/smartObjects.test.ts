// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { convertToSmart } from '../../src/engine/smartObjects';
import { getState } from '../../src/state/useEditorStore';
import { alphaAt, halfMask, layerById, setupDoc } from '../helpers/editor';

describe('convertToSmart', () => {
  it('non incorpora una maschera disattivata nella sorgente', () => {
    const layer = setupDoc(20, 20);
    getState().updateLayer(layer.id, { mask: halfMask(20, 20), maskEnabled: false });
    convertToSmart(layer.id);
    const smart = layerById(layer.id).smart;
    expect(smart).toBeDefined();
    expect(alphaAt(smart!.source, 2, 10)).toBe(255);
  });

  it('incorpora una maschera attiva nella sorgente', () => {
    const layer = setupDoc(20, 20);
    getState().updateLayer(layer.id, { mask: halfMask(20, 20), maskEnabled: true });
    convertToSmart(layer.id);
    const smart = layerById(layer.id).smart!;
    expect(alphaAt(smart.source, 2, 10)).toBe(0);
  });
});
