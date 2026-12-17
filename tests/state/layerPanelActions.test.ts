// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createArtboard, createTextLayer, textDataFromSettings } from '../../src/state/docFactory';
import { insertLayer, moveLayerIntoGroup } from '../../src/state/layerActions';
import { getState } from '../../src/state/useEditorStore';
import { startTextEditing } from '../../src/tools/vectorTools';
import { addRectLayer, setupDoc } from '../helpers/editor';

describe('azioni del pannello Livelli', () => {
  it('trascinare un livello su un gruppo vuoto di un\'altra tavola lo sposta su quella tavola', () => {
    setupDoc(20, 20);
    const s = getState();
    const ab2 = createArtboard('Tavola 2', 100, 50, 20, 20);
    s.patchDoc({ artboards: [...s.doc.artboards, ab2], groups: [{ id: 'g', name: 'Vuoto', visible: true, opacity: 1, blendMode: 'normal', collapsed: false, artboardId: ab2.id }] });
    const l = addRectLayer('R', '#00f', { x: 0, y: 0, w: 5, h: 5 }, { x: 3, y: 4 });
    moveLayerIntoGroup(l.id, 'g');
    const m = getState().doc.layers.find((x) => x.id === l.id)!;
    expect([m.groupId, m.artboardId, m.x, m.y]).toEqual(['g', ab2.id, 103, 54]);
  });

  it('aprire un altro testo mentre se ne modifica uno conferma prima quello in corso', () => {
    setupDoc(100, 100);
    const s = getState();
    const ab = s.doc.artboards[0];
    const a = createTextLayer(textDataFromSettings(s.settings, '#000', 'Primo'), 5, 5, ab);
    insertLayer(a, s.activeLayerId, 'Testo A');
    const empty = createTextLayer(textDataFromSettings(s.settings, '#000', ''), 30, 30, ab);
    getState().patchDoc({ layers: [...getState().doc.layers, empty] });
    startTextEditing(empty.id, true);
    startTextEditing(a.id, false);
    const d = getState().doc;
    expect(d.layers.some((l) => l.id === empty.id)).toBe(false);
    expect(getState().textEditing?.layerId).toBe(a.id);
  });
});
