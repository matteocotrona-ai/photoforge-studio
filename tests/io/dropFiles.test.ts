// @vitest-environment jsdom
import { writePsd } from 'ag-psd';
import { describe, expect, it } from 'vitest';
import { createCanvas, ctx2d } from '../../src/engine/canvasUtils';
import { handleDroppedFiles } from '../../src/io/dropFiles';
import { getState } from '../../src/state/useEditorStore';
import { setupDoc } from '../helpers/editor';

function psdFile(): File {
  const c = createCanvas(6, 4);
  ctx2d(c).fillRect(0, 0, 6, 4);
  const buf = writePsd({ width: 6, height: 4, canvas: c, children: [{ name: 'A', canvas: c }] });
  return new File([buf], 'foto.psd', { type: 'image/vnd.adobe.photoshop' });
}

describe('trascinamento sul canvas', () => {
  it('un PSD trascinato su un documento aperto diventa uno Smart Object nel punto di rilascio, senza errori', async () => {
    setupDoc(40, 40);
    const id = getState().doc.id;
    await handleDroppedFiles([psdFile()], { x: 30, y: 20 });
    const s = getState();
    expect(s.doc.id).toBe(id);
    const top = s.doc.layers.at(-1)!;
    expect(top.type).toBe('smart');
    expect([top.x + top.canvas.width / 2, top.y + top.canvas.height / 2]).toEqual([30, 20]);
    expect(s.toasts.some((t) => t.kind === 'error')).toBe(false);
  });

  it('i file non supportati vengono contati una volta sola', async () => {
    setupDoc(40, 40);
    await handleDroppedFiles([new File(['x'], 'note.txt', { type: 'text/plain' }), psdFile()], { x: 5, y: 5 });
    expect(getState().toasts.filter((t) => t.message.includes('1 file ignorato')).length).toBe(1);
  });
});
