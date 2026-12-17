import { describe, expect, it } from 'vitest';
import { hsvToRgb, rgbToHsv } from '../../src/engine/canvasUtils';

describe('conversioni HSB (come il selettore colore di Photoshop)', () => {
  it('colori primari e grigi', () => {
    expect(rgbToHsv(255, 0, 0)).toEqual([0, 1, 1]);
    expect(rgbToHsv(0, 0, 255)).toEqual([240, 1, 1]);
    expect(rgbToHsv(128, 128, 128)).toEqual([0, 0, 128 / 255]);
  });

  it('andata e ritorno senza perdite su tutti i canali', () => {
    for (const c of [[13, 153, 255], [229, 72, 77], [1, 2, 3], [255, 255, 0], [0, 0, 0]] as const) {
      const [h, s, v] = rgbToHsv(c[0], c[1], c[2]);
      expect(hsvToRgb(h, s, v)).toEqual([...c]);
    }
  });
});
