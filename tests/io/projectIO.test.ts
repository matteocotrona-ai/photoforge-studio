// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { deserializeProject, projectBlob, saveProject, type ProjectFile } from '../../src/io/projectIO';
import { getState } from '../../src/state/useEditorStore';
import { addRectLayer, setupDoc } from '../helpers/editor';

async function currentProject(): Promise<ProjectFile> {
  return JSON.parse(await (await projectBlob()).text()) as ProjectFile;
}

describe('progetto .json', () => {
  it('il file salvato a parti è JSON valido e si riapre con gli stessi livelli', async () => {
    setupDoc(20, 20);
    addRectLayer('Due', '#0f0', { x: 0, y: 0, w: 5, h: 5 });
    const doc = await deserializeProject(await currentProject());
    expect(doc.layers.map((l) => l.name)).toEqual(['Livello 1', 'Due']);
  });

  it('rifiuta immagini che puntano a indirizzi esterni', async () => {
    setupDoc(20, 20);
    const data = await currentProject();
    data.doc.layers[0].canvas = 'https://example.com/pixel.png';
    await expect(deserializeProject(data)).rejects.toThrow(/esterno/);
  });

  it('completa i campi mancanti di un progetto vecchio o modificato a mano', async () => {
    setupDoc(20, 20);
    const data = await currentProject();
    const partial = data.doc as unknown as Record<string, unknown>;
    delete partial.artboards;
    delete partial.slices;
    delete partial.paths;
    delete partial.groups;
    const doc = await deserializeProject(data);
    expect(doc.artboards.length).toBe(1);
    expect(doc.artboards[0]).toMatchObject({ x: 0, y: 0, width: 20, height: 20 });
    expect([doc.slices, doc.paths, doc.groups]).toEqual([[], [], []]);
  });

  it('un errore di salvataggio diventa un messaggio, non un errore silenzioso', async () => {
    const layer = setupDoc(20, 20);
    vi.spyOn(layer.canvas, 'toDataURL').mockImplementation(() => {
      throw new Error('canvas contaminato');
    });
    await expect(saveProject()).resolves.toBeUndefined();
    expect(getState().toasts.some((t) => t.kind === 'error' && t.message.includes('canvas contaminato'))).toBe(true);
  });
});
