// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildLayerTree, type TreeRow } from '../../src/components/panels/layerTree';
import { createArtboard } from '../../src/state/docFactory';
import { getState } from '../../src/state/useEditorStore';
import type { LayerGroup } from '../../src/types/document';
import { addRectLayer, setupDoc } from '../helpers/editor';

const R = { x: 0, y: 0, w: 2, h: 2 };
const group = (id: string, artboardId: string, collapsed = false): LayerGroup => ({ id, name: id, visible: true, opacity: 1, blendMode: 'normal', collapsed, artboardId });
const show = (rows: TreeRow[]) => rows.map((r) => `${'  '.repeat(r.depth)}${r.kind === 'artboard' ? r.artboard.name : r.kind === 'group' ? `[${r.group.name}]` : r.layer.name}`);

describe('albero del pannello Livelli', () => {
  it('dall’alto in basso, con i gruppi rientrati e i gruppi chiusi senza figli', () => {
    const base = setupDoc();
    const ab = getState().doc.artboards[0].id;
    getState().patchDoc({ groups: [group('G', ab), group('Chiuso', ab, true)] });
    addRectLayer('A', '#f00', R, { groupId: 'G' });
    addRectLayer('B', '#f00', R, { groupId: 'G' });
    addRectLayer('C', '#f00', R, { groupId: 'Chiuso' });
    addRectLayer('Top', '#f00', R);
    expect(show(buildLayerTree(getState().doc, 'all'))).toEqual(['Top', '[Chiuso]', '[G]', '  B', '  A', base.name]);
  });

  it('con più tavole le mostra come cartelle, la più recente in alto', () => {
    setupDoc();
    const s = getState();
    const ab2 = createArtboard('Tavola 2', 100, 0, 20, 20);
    s.patchDoc({ artboards: [...s.doc.artboards, ab2], groups: [group('Vuoto', ab2.id)] });
    addRectLayer('Su 2', '#f00', R, { artboardId: ab2.id });
    expect(show(buildLayerTree(getState().doc, 'all'))).toEqual(['Tavola 2', '  [Vuoto]', '  Su 2', 'Tavola 1', '  Livello 1']);
  });

  it('il filtro per tipo tiene solo i livelli corrispondenti e i loro gruppi', () => {
    setupDoc();
    const ab = getState().doc.artboards[0].id;
    getState().patchDoc({ groups: [group('G', ab, true), group('Altro', ab)] });
    addRectLayer('Testo', '#f00', R, { groupId: 'G', type: 'text' });
    addRectLayer('Pixel', '#f00', R, { groupId: 'Altro' });
    expect(show(buildLayerTree(getState().doc, 'text'))).toEqual(['[G]', '  Testo']);
  });
});
