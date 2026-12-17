// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createCanvas } from '../../src/engine/canvasUtils';
import { convertToSmart, replaceSmartContent } from '../../src/engine/smartObjects';
import { getState, useEditorStore } from '../../src/state/useEditorStore';
import { commitTransform, startTransform } from '../../src/tools/moveAndTransform';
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

describe('maschera degli Smart Object', () => {
  function smartWithMask() {
    const layer = setupDoc(20, 20);
    convertToSmart(layer.id);
    getState().updateLayer(layer.id, { mask: halfMask(20, 20), maskEnabled: true });
    return layerById(layer.id);
  }

  it('sostituire il contenuto mantiene la maschera ferma nel documento', () => {
    const l = smartWithMask();
    replaceSmartContent(l.id, createCanvas(10, 10));
    const after = layerById(l.id);
    expect(after.mask!.width).toBe(after.canvas.width);
    expect(after.mask!.height).toBe(after.canvas.height);
    // x=6 nel documento era nascosto (metà sinistra), x=14 visibile
    expect(alphaAt(after.mask!, 6 - after.x, 10 - after.y)).toBe(0);
    expect(alphaAt(after.mask!, 14 - after.x, 10 - after.y)).toBe(255);
  });

  it('la trasformazione libera ridimensiona la maschera invece di eliminarla', () => {
    const l = smartWithMask();
    getState().setActiveLayer(l.id);
    startTransform();
    const t = getState().transform!;
    useEditorStore.setState({ transform: { ...t, cur: { ...t.cur, x: 0, y: 0, w: 40, h: 40 } } });
    commitTransform();
    const after = layerById(l.id);
    expect(after.mask).not.toBeNull();
    expect(after.mask!.width).toBe(40);
    expect(alphaAt(after.mask!, 5, 20)).toBe(0);
    expect(alphaAt(after.mask!, 35, 20)).toBe(255);
  });
});
