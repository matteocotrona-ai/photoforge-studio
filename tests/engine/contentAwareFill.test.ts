// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { contentAwareFill } from '../../src/engine/contentAwareFill';

function noiseImage(w: number, h: number, seed: number): ImageData {
  const img = new ImageData(w, h);
  let s = seed;
  for (let i = 0; i < w * h; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const v = (s >> 16) & 1 ? 255 : 0;
    img.data.set([v, v, v, 255], i * 4);
  }
  return img;
}

describe('contentAwareFill', () => {
  it('copia solo pixel noti: l\'interno del buco non contiene medie provvisorie', async () => {
    const w = 48;
    const h = 48;
    const hole = new Uint8Array(w * h);
    for (let y = 14; y < 34; y++) for (let x = 14; x < 34; x++) hole[y * w + x] = 1;
    const out = await contentAwareFill(noiseImage(w, h, 7), hole, { seed: 3 });
    const greys: number[] = [];
    for (let y = 17; y < 31; y++)
      for (let x = 17; x < 31; x++) {
        const v = out.data[(y * w + x) * 4];
        if (v !== 0 && v !== 255) greys.push(v);
      }
    expect(greys).toEqual([]);
  });
});
