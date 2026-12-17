// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { getState } from '../../src/state/useEditorStore';
import { overlay } from '../../src/tools/toolState';
import { dispatchPointer, selectTool } from '../../src/tools/toolRegistry';
import { setupDoc } from '../helpers/editor';
import { ptr } from '../helpers/pointer';

describe('Pennello correttivo al volo', () => {
  it('scarta il risultato se il livello cambia mentre calcola', async () => {
    const layer = setupDoc(40, 40);
    overlay.cloneSource = null;
    overlay.cloneOffset = null;
    getState().setSettings({ brushSize: 6 });
    selectTool('healing');
    dispatchPointer('down', ptr(20, 20));
    dispatchPointer('up', ptr(20, 20));
    getState().touchLayer(layer.id);
    getState().commit('Pennello');
    await vi.waitFor(() => expect(getState().busy).toBeNull());
    expect(getState().history.at(-1)?.label).toBe('Pennello');
    expect(getState().toasts.some((t) => t.message.includes('modificato durante'))).toBe(true);
  });

  it('senza interferenze registra la correzione e libera l\'indicatore', async () => {
    setupDoc(40, 40);
    overlay.cloneSource = null;
    overlay.cloneOffset = null;
    selectTool('healing');
    dispatchPointer('down', ptr(20, 20));
    dispatchPointer('up', ptr(20, 20));
    await vi.waitFor(() => expect(getState().busy).toBeNull());
    expect(getState().history.at(-1)?.label).toBe('Pennello correttivo al volo');
  });
});
