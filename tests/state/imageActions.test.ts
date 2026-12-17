// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createArtboard, createShapeLayer } from '../../src/state/docFactory';
import { resizeImage, transformCanvas, trimTransparent } from '../../src/state/imageActions';
import { insertLayer } from '../../src/state/layerActions';
import { getState } from '../../src/state/useEditorStore';
import { addRectLayer, halfMask, layerById, setupDoc } from '../helpers/editor';

describe('Dimensione immagine', () => {
  it('ridimensiona la maschera dei livelli vettoriali invece di eliminarla', () => {
    setupDoc(40, 40);
    const ab = getState().doc.artboards[0];
    const shape = createShapeLayer({ kind: 'rect', w: 20, h: 20, fill: '#00f', stroke: null, strokeWidth: 0, radius: 0, flipX: false, flipY: false }, 10, 10, ab);
    insertLayer(shape, null, 'Forma');
    const l = layerById(shape.id);
    getState().updateLayer(l.id, { mask: halfMask(l.canvas.width, l.canvas.height), maskEnabled: true });
    resizeImage(20, 20);
    const r = layerById(shape.id);
    expect(r.mask).not.toBeNull();
    expect(r.mask!.width).toBe(r.canvas.width);
  });
});

describe('Ruota quadro', () => {
  it('ruota anche tracciati e sezioni', () => {
    setupDoc(40, 20);
    getState().patchDoc({
      paths: [{ id: 'p', name: 'T', closed: false, points: [{ x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, smooth: false }] }],
      slices: [{ id: 's', name: 'S', x: 0, y: 0, w: 10, h: 5 }],
    });
    transformCanvas('rot-90');
    const d = getState().doc;
    // angolo in alto a sinistra di un 40×20 ruotato di 90° in senso orario → in alto a destra del 20×40
    expect(d.paths[0].points[0].x).toBeCloseTo(d.artboards[0].x + 20);
    expect(d.paths[0].points[0].y).toBeCloseTo(d.artboards[0].y);
    expect(d.slices.length).toBe(1);
    expect(d.slices[0].w).toBe(5);
    expect(d.slices[0].h).toBe(10);
  });
});

describe('Rifila', () => {
  it('con più tavole considera solo il contenuto della tavola attiva', () => {
    setupDoc(40, 40, 'rgba(0,0,0,0)');
    const second = createArtboard('Tavola 2', 100, 0, 40, 40, 'transparent');
    getState().patchDoc({ artboards: [...getState().doc.artboards, second] });
    const l = addRectLayer('A', '#f00', { x: 5, y: 5, w: 10, h: 10 });
    getState().patchDoc({ layers: [...getState().doc.layers, { ...l, id: 'b', artboardId: second.id, x: 100, y: 0 }] });
    getState().setActiveLayer(l.id);
    trimTransparent();
    const ab = getState().doc.artboards[0];
    expect({ x: ab.x, y: ab.y, w: ab.width, h: ab.height }).toEqual({ x: 5, y: 5, w: 10, h: 10 });
  });
});
