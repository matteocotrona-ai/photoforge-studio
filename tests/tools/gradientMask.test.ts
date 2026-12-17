// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createCanvas, ctx2d } from '../../src/engine/canvasUtils';
import { buildSelection } from '../../src/engine/selection';
import { getState } from '../../src/state/useEditorStore';
import { dispatchPointer, selectTool } from '../../src/tools/toolRegistry';
import { alphaAt, layerById, setupDoc } from '../helpers/editor';
import { ptr } from '../helpers/pointer';

function whiteMaskDoc() {
  const layer = setupDoc(20, 20);
  const m = createCanvas(20, 20);
  const c = ctx2d(m);
  c.fillStyle = '#fff';
  c.fillRect(0, 0, 20, 20);
  getState().updateLayer(layer.id, { mask: m, maskEnabled: true, editingMask: true });
  const sel = createCanvas(20, 20);
  ctx2d(sel).fillRect(0, 0, 10, 20);
  getState().setSelection(buildSelection(sel, 0, 0));
  return layer;
}

function drag(x1: number, x2: number) {
  selectTool('gradient');
  dispatchPointer('down', ptr(x1, 10));
  dispatchPointer('move', ptr(x2, 10));
  dispatchPointer('up', ptr(x2, 10));
}

describe('Sfumatura sulla maschera con selezione', () => {
  it('fuori dalla selezione la maschera resta invariata', () => {
    const layer = whiteMaskDoc();
    drag(0, 10);
    const m = layerById(layer.id).mask!;
    expect(alphaAt(m, 15, 10)).toBe(255);
    expect(alphaAt(m, 9, 10)).toBeLessThan(60);
  });

  it('con opacità 50% fuori selezione resta piena e dentro si mescola', () => {
    const layer = whiteMaskDoc();
    getState().setSettings({ opacity: 0.5 });
    drag(0, 10);
    const m = layerById(layer.id).mask!;
    expect(alphaAt(m, 15, 10)).toBe(255);
    expect(alphaAt(m, 9, 10)).toBeGreaterThan(110);
    expect(alphaAt(m, 9, 10)).toBeLessThan(150);
  });
});
