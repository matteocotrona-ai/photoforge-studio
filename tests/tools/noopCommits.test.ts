// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createCanvas } from '../../src/engine/canvasUtils';
import { buildSelection } from '../../src/engine/selection';
import { selectTool, dispatchPointer } from '../../src/tools/toolRegistry';
import { commitTextEditing, startTextEditing } from '../../src/tools/vectorTools';
import { createTextLayer, textDataFromSettings } from '../../src/state/docFactory';
import { insertLayer } from '../../src/state/layerActions';
import { getState } from '../../src/state/useEditorStore';
import { setupDoc } from '../helpers/editor';
import { ptr } from '../helpers/pointer';

function click(x: number, y: number) {
  dispatchPointer('down', ptr(x, y));
  dispatchPointer('up', ptr(x, y));
}

describe('nessuna voce di storico per azioni senza effetto', () => {
  it('un clic con Sposta senza trascinare non registra nulla', () => {
    setupDoc();
    selectTool('move');
    const n = getState().history.length;
    click(5, 5);
    expect(getState().history.length).toBe(n);
  });

  it('un clic con Sposta su una selezione senza trascinare non registra nulla', () => {
    setupDoc();
    const c = createCanvas(20, 20);
    c.getContext('2d')!.fillRect(2, 2, 6, 6);
    getState().setSelection(buildSelection(c, 0, 0));
    selectTool('move');
    const n = getState().history.length;
    click(4, 4);
    expect(getState().history.length).toBe(n);
  });

  it('un clic con lo strumento Tavola sulla tavola non registra nulla', () => {
    setupDoc();
    selectTool('artboard');
    const n = getState().history.length;
    click(5, 5);
    expect(getState().history.length).toBe(n);
  });

  it('confermare un testo esistente non modificato non registra nulla', () => {
    setupDoc();
    const layer = createTextLayer(textDataFromSettings(getState().settings, '#000', 'Ciao'), 0, 0, getState().doc.artboards[0]);
    insertLayer(layer, null, 'Nuovo livello di testo');
    const n = getState().history.length;
    startTextEditing(layer.id, false);
    commitTextEditing();
    expect(getState().history.length).toBe(n);
  });
});
