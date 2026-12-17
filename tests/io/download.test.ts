// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob, resetDownloadHost } from '../../src/io/download';

type W = { claude?: { use: (n: string) => Promise<unknown> } };

afterEach(() => {
  delete (window as W).claude;
  resetDownloadHost();
  vi.restoreAllMocks();
});

describe('download dei file', () => {
  it('nel browser normale usa un collegamento di download', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    expect(await downloadBlob(new Blob(['a']), 'foto.png')).toBe(true);
    expect(click).toHaveBeenCalledOnce();
  });

  it('nella pagina pubblicata su claude.ai passa dal permesso "downloads"', async () => {
    const save = vi.fn(async () => ({ status: 'saved' }));
    const use = vi.fn(async (n: string) => (n === 'downloads' ? { save } : null));
    (window as W).claude = { use };
    const blob = new Blob(['a']);
    expect(await downloadBlob(blob, 'foto.png')).toBe(true);
    expect(save).toHaveBeenCalledWith({ filename: 'foto.png', data: blob });
    expect(use).toHaveBeenCalledWith('downloads');
  });

  it('se chi guarda rifiuta il salvataggio restituisce false senza errore', async () => {
    (window as W).claude = { use: async () => ({ save: async () => Promise.reject({ code: 'declined', message: 'no' }) }) };
    expect(await downloadBlob(new Blob(['a']), 'foto.png')).toBe(false);
  });

  it('un formato non ammesso dalla pagina pubblicata dà un errore che spiega cosa fare', async () => {
    (window as W).claude = { use: async () => ({ save: async () => Promise.reject({ code: 'rejected_extension', message: 'x' }) }) };
    await expect(downloadBlob(new Blob(['a']), 'script.jsx')).rejects.toThrow(/\.jsx.*Copia/);
  });
});
