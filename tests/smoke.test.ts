import { describe, expect, it } from 'vitest';
import { makeImage } from './helpers/imageData';

describe('banco di prova', () => {
  it('makeImage riempie ogni pixel con il colore dato', () => {
    const img = makeImage(2, 2, [1, 2, 3, 4]);
    expect(img.width).toBe(2);
    expect(img.data.length).toBe(16);
    expect(img.data[4]).toBe(1);
    expect(img.data[15]).toBe(4);
  });
});
