// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createCanvas, ctx2d } from '../../src/engine/canvasUtils';
import { OUTPUT_DIR, runBatch } from '../../src/io/batchRunner';
import { openFolder } from '../../src/io/fileSystem';
import type { BatchJob } from '../../src/types/workspace';
import { memDir } from '../helpers/memoryFs';

function png(w = 4, h = 4): Blob {
  const c = createCanvas(w, h);
  ctx2d(c).fillRect(0, 0, w, h);
  const bin = atob(c.toDataURL('image/png').split(',')[1]);
  return new Blob([Uint8Array.from(bin, (ch) => ch.charCodeAt(0))], { type: 'image/png' });
}

const win = window as unknown as { showDirectoryPicker?: unknown };
afterEach(() => delete win.showDirectoryPicker);

describe('cartella locale', () => {
  it("l'elenco salta la cartella dei risultati e i file illeggibili", async () => {
    const root = memDir('foto');
    root.files.set('a.png', png());
    root.files.set('bloccato.png', 'broken');
    (await root.getDirectoryHandle(OUTPUT_DIR, { create: true })).files.set('a-out.webp', png());
    win.showDirectoryPicker = async () => root;
    const folder = await openFolder();
    expect(folder.entries.map((e) => e.path)).toEqual(['a.png']);
  });

  it('il batch non sovrascrive risultati con lo stesso nome', async () => {
    const root = memDir('foto');
    root.files.set('foto.png', png());
    root.files.set('foto.jpg', png());
    win.showDirectoryPicker = async () => root;
    const folder = await openFolder();
    const job: BatchJob = { id: 'b', action: 'convert', format: 'webp', quality: 0.9, maxSize: 0, suffix: '', total: 0, done: 0, failed: 0, running: false, log: [] };
    const res = await runBatch(job, { folder, entries: folder.entries, filters: null, useAI: false, onUpdate: () => undefined });
    expect(res.failed).toBe(0);
    expect([...(root.dirs.get(OUTPUT_DIR)?.files.keys() ?? [])].sort()).toEqual(['foto-2.webp', 'foto.webp']);
  });
});
