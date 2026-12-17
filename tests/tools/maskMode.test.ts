// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ctx2d } from '../../src/engine/canvasUtils';
import { strokePath } from '../../src/state/editActions';
import { getState } from '../../src/state/useEditorStore';
import { dispatchPointer, selectTool } from '../../src/tools/toolRegistry';
import type { ToolId } from '../../src/types/tools';
import { alphaAt, halfMask, layerById, setupDoc } from '../helpers/editor';
import { ptr } from '../helpers/pointer';

function rgbaAt(c: HTMLCanvasElement, x: number, y: number): number[] {
  return Array.from(ctx2d(c).getImageData(x, y, 1, 1).data);
}

function maskModeDoc() {
  const layer = setupDoc(20, 20, '#ff0000');
  const ctx = ctx2d(layer.canvas);
  ctx.fillStyle = '#0000ff';
  ctx.fillRect(10, 0, 10, 20);
  getState().updateLayer(layer.id, { mask: halfMask(20, 20), maskEnabled: true, editingMask: true });
  return layerById(layer.id);
}

function stroke(tool: ToolId, x: number, y: number) {
  selectTool(tool);
  dispatchPointer('down', ptr(x, y));
  dispatchPointer('move', ptr(x + 1, y));
  dispatchPointer('up', ptr(x + 1, y));
}

describe('strumenti in modifica maschera', () => {
  it.each(['dodge', 'burn', 'sponge', 'history-brush', 'mixer-brush', 'magic-eraser'] as ToolId[])('%s rifiuta e offre Modifica pixel', (tool) => {
    const l = maskModeDoc();
    const before = rgbaAt(l.canvas, 5, 5);
    stroke(tool, 5, 5);
    expect(rgbaAt(layerById(l.id).canvas, 5, 5)).toEqual(before);
    expect(getState().toasts.some((t) => t.action?.label === 'Modifica pixel')).toBe(true);
  });

  it('Sfoca agisce sulla maschera, non sui pixel', () => {
    const l = maskModeDoc();
    getState().setSettings({ brushSize: 8, strength: 1, hardness: 1 });
    stroke('blur-tool', 10, 10);
    const after = layerById(l.id);
    expect(rgbaAt(after.canvas, 9, 10)).toEqual([255, 0, 0, 255]);
    const a = alphaAt(after.mask!, 9, 10);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(255);
  });

  it('Traccia tracciato in modifica maschera scrive sulla maschera', () => {
    const l = maskModeDoc();
    getState().setFg('#000000');
    getState().setSettings({ brushSize: 4, hardness: 1, opacity: 1, flow: 1 });
    getState().patchDoc({
      paths: [{ id: 'p1', name: 'T', closed: false, points: [12, 18].map((x) => ({ x, y: 10, inX: x, inY: 10, outX: x, outY: 10, smooth: false })) }],
    });
    strokePath('p1');
    const after = layerById(l.id);
    expect(rgbaAt(after.canvas, 15, 10)).toEqual([0, 0, 255, 255]);
    expect(alphaAt(after.mask!, 15, 10)).toBeLessThan(50);
  });

  it('con editingMask rimasto attivo ma senza maschera il pennello usa il colore di primo piano', () => {
    const layer = setupDoc(20, 20, '#ffffff');
    getState().updateLayer(layer.id, { editingMask: true, mask: null });
    getState().setFg('#ff0000');
    getState().setSettings({ brushSize: 6, hardness: 1, opacity: 1, flow: 1 });
    stroke('brush', 10, 10);
    expect(rgbaAt(layerById(layer.id).canvas, 10, 10)).toEqual([255, 0, 0, 255]);
  });
});
