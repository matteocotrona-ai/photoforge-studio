// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildMenus } from '../../src/components/menuDefinitions';
import { getState } from '../../src/state/useEditorStore';
import { setupDoc } from '../helpers/editor';

function fileItem(label: string) {
  const file = buildMenus().find((m) => m.label === 'File');
  const item = file?.items().find((i) => 'label' in i && i.label === label);
  if (!item || !('action' in item) || !item.action) throw new Error(`voce ${label} assente`);
  return item.action;
}

const settle = () => new Promise((r) => setTimeout(r, 50));

describe('menu File', () => {
  it("un errore dell'esportazione rapida viene mostrato invece di andare perso", async () => {
    setupDoc();
    // jsdom non implementa URL.createObjectURL: il download fallisce come in un browser che lo blocca
    fileItem('Esportazione rapida come PNG')();
    await settle();
    expect(getState().toasts.some((t) => t.kind === 'error')).toBe(true);
  });

  it("l'esportazione rapida riuscita lo conferma", async () => {
    setupDoc();
    const orig = URL.createObjectURL;
    URL.createObjectURL = () => 'blob:test';
    URL.revokeObjectURL = () => undefined;
    try {
      fileItem('Esportazione rapida come PNG')();
      await settle();
      expect(getState().toasts.some((t) => t.kind === 'success' && t.message.includes('Test.png'))).toBe(true);
    } finally {
      URL.createObjectURL = orig;
    }
  });
});
