// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ctx2d } from '../../src/engine/canvasUtils';
import { runBackgroundRemoval, runContentAwareFill } from '../../src/engine/engineActions';
import { deleteLayer } from '../../src/state/layerActions';
import { getState } from '../../src/state/useEditorStore';
import { alphaAt, halfMask, layerById, setupDoc } from '../helpers/editor';

function subjectDoc() {
  const layer = setupDoc(40, 40, '#ffffff');
  const ctx = ctx2d(layer.canvas);
  ctx.fillStyle = '#000';
  ctx.fillRect(10, 10, 20, 20);
  getState().setSettings({ removeBgUseAI: false });
  return layer;
}

describe('maschere disattivate nei motori', () => {
  it('Rimuovi sfondo ignora una maschera disattivata', async () => {
    const layer = subjectDoc();
    getState().updateLayer(layer.id, { mask: halfMask(40, 40), maskEnabled: false });
    await runBackgroundRemoval();
    const after = layerById(layer.id);
    expect(after.maskEnabled).toBe(true);
    expect(alphaAt(after.mask!, 15, 20)).toBe(255);
  });

  it('Rimuovi sfondo interseca una maschera attiva', async () => {
    const layer = subjectDoc();
    getState().updateLayer(layer.id, { mask: halfMask(40, 40), maskEnabled: true });
    await runBackgroundRemoval();
    expect(alphaAt(layerById(layer.id).mask!, 15, 20)).toBe(0);
  });

  it('Content-Aware Fill non usa come area una maschera disattivata', async () => {
    const layer = subjectDoc();
    getState().updateLayer(layer.id, { mask: halfMask(40, 40), maskEnabled: false });
    const before = getState().historyIndex;
    await runContentAwareFill();
    expect(getState().historyIndex).toBe(before);
    expect(getState().toasts.some((t) => t.message.startsWith('Crea una selezione'))).toBe(true);
  });
});

describe('livello cambiato durante un motore asincrono', () => {
  it('Content-Aware Fill non scrive né registra se il livello è stato eliminato', async () => {
    const layer = subjectDoc();
    getState().updateLayer(layer.id, { mask: halfMask(40, 40), maskEnabled: true });
    const run = runContentAwareFill();
    deleteLayer(layer.id);
    await run;
    expect(getState().history.at(-1)?.label).toBe('Elimina livello');
    expect(getState().toasts.some((t) => t.kind === 'warning' && t.message.includes('modificato durante'))).toBe(true);
  });

  it('Rimuovi sfondo non applica la maschera se il livello è stato eliminato', async () => {
    const layer = subjectDoc();
    const run = runBackgroundRemoval();
    deleteLayer(layer.id);
    await run;
    expect(getState().history.at(-1)?.label).toBe('Elimina livello');
    expect(getState().toasts.some((t) => t.kind === 'warning' && t.message.includes('modificato durante'))).toBe(true);
  });
});
