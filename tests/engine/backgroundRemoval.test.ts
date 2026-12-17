import { describe, expect, it } from 'vitest';
import { removeBackgroundLocal } from '../../src/engine/backgroundRemoval';
import { makeImage, setPixel } from '../helpers/imageData';

function paintRect(img: ImageData, x0: number, y0: number, w: number, h: number, rgba: [number, number, number, number]) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) setPixel(img, x, y, rgba);
}

describe('removeBackgroundLocal', () => {
  it('rimuove del tutto le macchie isolate più piccole dell\'area minima', () => {
    const img = makeImage(40, 40, [255, 255, 255, 255]);
    paintRect(img, 19, 19, 3, 3, [0, 0, 0, 255]);
    const mask = removeBackgroundLocal(img);
    expect(mask[20 * 40 + 20]).toBeLessThan(10);
  });

  it('mantiene opaco il soggetto grande al centro', () => {
    const img = makeImage(40, 40, [255, 255, 255, 255]);
    paintRect(img, 10, 10, 20, 20, [0, 0, 0, 255]);
    const mask = removeBackgroundLocal(img);
    expect(mask[20 * 40 + 20]).toBe(255);
    expect(mask[2 * 40 + 2]).toBe(0);
  });
});
