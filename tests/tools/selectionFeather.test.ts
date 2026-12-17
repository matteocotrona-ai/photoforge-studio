// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createArtboard } from '../../src/state/docFactory';
import { reorderLayer } from '../../src/state/layerActions';
import { getState } from '../../src/state/useEditorStore';
import { dispatchPointer, selectTool } from '../../src/tools/toolRegistry';
import { addRectLayer, alphaAt, layerById, setupDoc } from '../helpers/editor';
import { ptr } from '../helpers/pointer';

function marquee(x1: number, y1: number, x2: number, y2: number, shift = false) {
  dispatchPointer('down', ptr(x1, y1, { shift }));
  dispatchPointer('move', ptr(x2, y2, { shift }));
  dispatchPointer('up', ptr(x2, y2, { shift }));
}

describe('Sfumatura della selezione', () => {
  it('si applica anche all\'area aggiunta con Maiusc', () => {
    setupDoc(80, 40);
    selectTool('marquee-rect');
    getState().setSettings({ feather: 0 });
    marquee(2, 2, 20, 38);
    getState().setSettings({ feather: 4 });
    marquee(40, 10, 70, 30, true);
    const sel = getState().selection!;
    expect(alphaAt(sel.canvas, 40 - sel.x, 20 - sel.y)).toBeGreaterThan(20);
    expect(alphaAt(sel.canvas, 40 - sel.x, 20 - sel.y)).toBeLessThan(235);
    // la parte esistente resta netta
    expect(alphaAt(sel.canvas, 2 - sel.x, 20 - sel.y)).toBe(255);
  });
});

describe('Riordino tra tavole', () => {
  it('spostare un livello su un\'altra tavola ne conserva la posizione relativa', () => {
    setupDoc(40, 40);
    const t2 = createArtboard('Tavola 2', 2000, 0, 40, 40, 'transparent');
    getState().patchDoc({ artboards: [...getState().doc.artboards, t2] });
    const a = addRectLayer('A', '#f00', { x: 0, y: 0, w: 5, h: 5 }, { x: 10, y: 10 });
    const b = addRectLayer('B', '#0f0', { x: 0, y: 0, w: 5, h: 5 }, { artboardId: t2.id, x: 2000, y: 0 });
    reorderLayer(a.id, b.id, 'above');
    const moved = layerById(a.id);
    expect(moved.artboardId).toBe(t2.id);
    expect([moved.x, moved.y]).toEqual([2010, 10]);
  });
});
