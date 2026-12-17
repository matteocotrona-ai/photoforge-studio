// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { toggleClipping } from '../../src/state/maskActions';
import { getState } from '../../src/state/useEditorStore';
import { addRectLayer, layerById, setupDoc } from '../helpers/editor';

describe('maschera di ritaglio', () => {
  it('crea e rilascia con un passo di storia ciascuno', () => {
    setupDoc();
    const top = addRectLayer('Su', '#00f', { x: 0, y: 0, w: 4, h: 4 });
    const n = getState().history.length;
    toggleClipping(top.id);
    expect(layerById(top.id).clipped).toBe(true);
    toggleClipping(top.id);
    expect(layerById(top.id).clipped).toBe(false);
    expect(getState().history.length).toBe(n + 2);
  });

  it('il livello più in basso non ha nulla a cui ritagliarsi: nessuna modifica, con spiegazione', () => {
    const base = setupDoc();
    const n = getState().history.length;
    toggleClipping(base.id);
    expect(layerById(base.id).clipped).toBe(false);
    expect(getState().history.length).toBe(n);
    expect(getState().toasts.at(-1)?.message).toMatch(/sotto/);
  });
});
