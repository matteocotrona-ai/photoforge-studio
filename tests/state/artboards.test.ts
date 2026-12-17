// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { rotatedBounds } from '../../src/engine/geometry';
import { alignActiveLayer, deleteArtboard } from '../../src/state/artboardActions';
import { createArtboard } from '../../src/state/docFactory';
import { activeArtboard } from '../../src/state/layerActions';
import { getState } from '../../src/state/useEditorStore';
import { dispatchPointer, selectTool } from '../../src/tools/toolRegistry';
import { addRectLayer, setupDoc } from '../helpers/editor';
import { ptr } from '../helpers/pointer';

function withSecondArtboard() {
  setupDoc(20, 20);
  const s = getState();
  const ab2 = createArtboard('Tavola 2', 100, 0, 30, 30);
  s.patchDoc({ artboards: [...s.doc.artboards, ab2] });
  s.commit('Nuova tavola');
  return ab2;
}

describe('tavole da disegno', () => {
  it('un clic con lo strumento Tavola su una tavola vuota la rende attiva', () => {
    const ab2 = withSecondArtboard();
    selectTool('artboard');
    dispatchPointer('down', ptr(110, 10));
    dispatchPointer('up', ptr(110, 10));
    expect(activeArtboard().id).toBe(ab2.id);
  });

  it('scegliere poi un livello di un\'altra tavola fa seguire la tavola attiva al livello', () => {
    withSecondArtboard();
    selectTool('artboard');
    dispatchPointer('down', ptr(110, 10));
    dispatchPointer('up', ptr(110, 10));
    const s = getState();
    s.setActiveLayer(s.doc.layers[0].id);
    expect(activeArtboard().id).toBe(s.doc.artboards[0].id);
  });

  it('eliminare la tavola attiva non tocca le altre e rimuove anche i suoi gruppi', () => {
    const ab2 = withSecondArtboard();
    const s = getState();
    s.patchDoc({ groups: [{ id: 'g2', name: 'Header', visible: true, opacity: 1, blendMode: 'normal', collapsed: false, artboardId: ab2.id }] });
    useActive(ab2.id);
    deleteArtboard(ab2.id);
    const d = getState().doc;
    expect(d.artboards.map((a) => a.name)).toEqual(['Tavola 1']);
    expect(d.layers).toHaveLength(1);
    expect(d.groups).toEqual([]);
  });

  it('allineare a sinistra un livello ruotato porta il suo ingombro visibile sul bordo', () => {
    setupDoc(200, 200);
    const l = addRectLayer('R', '#00f', { x: 50, y: 50, w: 100, h: 20 }, { rotation: Math.PI / 4 });
    getState().setActiveLayer(l.id);
    alignActiveLayer('l');
    const m = getState().doc.layers.find((x) => x.id === l.id)!;
    const b = rotatedBounds({ x: m.x, y: m.y, w: m.canvas.width, h: m.canvas.height, rotation: m.rotation });
    expect(Math.abs(b.x)).toBeLessThanOrEqual(0.5);
  });
});

function useActive(id: string) {
  selectTool('artboard');
  const ab = getState().doc.artboards.find((a) => a.id === id)!;
  dispatchPointer('down', ptr(ab.x + 2, ab.y + 2));
  dispatchPointer('up', ptr(ab.x + 2, ab.y + 2));
}
