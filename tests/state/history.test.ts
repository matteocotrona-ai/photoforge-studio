// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { editSmartContents, convertToSmart } from '../../src/engine/smartObjects';
import { createDocument } from '../../src/state/docFactory';
import { guardPaintable } from '../../src/state/layerActions';
import { getState, useEditorStore } from '../../src/state/useEditorStore';
import { setupDoc } from '../helpers/editor';

describe('storico', () => {
  it('resta a 30 voci e annulla/ripeti attraversano tutto senza errori', () => {
    setupDoc();
    for (let i = 0; i < 35; i++) getState().commit(`Passo ${i}`);
    expect(getState().history.length).toBe(30);
    for (let i = 0; i < 29; i++) getState().undo();
    expect(getState().historyIndex).toBe(0);
    for (let i = 0; i < 29; i++) getState().redo();
    expect(getState().historyIndex).toBe(29);
  });

  it('la sorgente del Pennello storia segue la stessa voce quando lo storico scorre', () => {
    setupDoc();
    for (let i = 0; i < 30; i++) getState().commit(`Passo ${i}`);
    const picked = getState().history[5].id;
    useEditorStoreSet({ historyBrushSource: 5 });
    getState().commit('Ancora uno');
    expect(getState().history[getState().historyBrushSource].id).toBe(picked);
  });

  it('annullare un cambio profilo ripristina anche la prova colore', () => {
    setupDoc();
    getState().patchDoc({ colorProfile: 'cmyk-sim', softProof: true });
    getState().commit('Profilo CMYK');
    getState().undo();
    expect(getState().doc.colorProfile).toBe('srgb');
    expect(getState().doc.softProof).toBe(false);
  });

  it('aprire un documento chiude la modifica di uno Smart Object in corso', () => {
    const layer = setupDoc();
    convertToSmart(layer.id);
    editSmartContents(layer.id);
    expect(getState().smartStack.length).toBe(1);
    getState().loadDocument(createDocument('Altro', 10, 10, 'srgb', '#fff'), 'Apri');
    expect(getState().smartStack.length).toBe(0);
  });

  it('un livello bloccato non è dipingibile e il toast offre Sblocca', () => {
    const layer = setupDoc();
    getState().updateLayer(layer.id, { locked: true });
    expect(guardPaintable()).toBeNull();
    expect(getState().toasts.some((t) => t.action?.label === 'Sblocca')).toBe(true);
  });
});

function useEditorStoreSet(p: Partial<ReturnType<typeof getState>>) {
  useEditorStore.setState(p);
}
