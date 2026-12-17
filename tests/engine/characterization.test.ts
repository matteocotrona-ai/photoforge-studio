import { describe, expect, it } from 'vitest';
import { hexToRgb, rgbToHex } from '../../src/engine/canvasUtils';
import { cmykToRgb, readIccProfile, rgbToCmyk } from '../../src/engine/colorManagement';
import { applyPixelAdjustments } from '../../src/engine/filters';
import { floodFillMask } from '../../src/engine/floodFill';
import { rectFromPoints } from '../../src/engine/geometry';
import { DEFAULT_FILTERS } from '../../src/types/document';
import { makeImage, setPixel } from '../helpers/imageData';

describe('floodFillMask', () => {
  it('con tolleranza 0 riempie tutta l\'area uniforme', () => {
    const mask = floodFillMask(makeImage(4, 4, [255, 0, 0, 255]), 0, 0, { tolerance: 0, contiguous: true });
    expect(Array.from(mask).filter((v) => v === 255).length).toBe(16);
  });

  it('con tolleranza 0 esclude un pixel di colore diverso', () => {
    const img = makeImage(4, 4, [255, 0, 0, 255]);
    setPixel(img, 1, 1, [0, 0, 255, 255]);
    const mask = floodFillMask(img, 0, 0, { tolerance: 0, contiguous: true });
    expect(mask[1 * 4 + 1]).toBe(0);
    expect(mask[0]).toBe(255);
  });
});

describe('colori', () => {
  it('bianco e nero in CMYK', () => {
    expect(rgbToCmyk(255, 255, 255)).toEqual({ c: 0, m: 0, y: 0, k: 0 });
    expect(rgbToCmyk(0, 0, 0).k).toBe(100);
  });

  it('il limite inchiostri resta entro il 300%', () => {
    for (const [r, g, b] of [[0, 0, 0], [20, 10, 40], [90, 0, 0], [0, 60, 30]]) {
      const c = rgbToCmyk(r, g, b);
      expect(c.c + c.m + c.y + c.k).toBeLessThanOrEqual(300.5);
    }
  });

  it('CMYK nullo torna al bianco', () => {
    expect(cmykToRgb(0, 0, 0, 0)).toEqual([255, 255, 255]);
  });

  it('esadecimale andata e ritorno', () => {
    expect(hexToRgb('#0d99ff')).toEqual([13, 153, 255]);
    expect(rgbToHex(13, 153, 255)).toBe('#0d99ff');
  });
});

describe('geometria', () => {
  it('rettangolo da due punti in qualunque ordine', () => {
    expect(rectFromPoints({ x: 10, y: 10 }, { x: 0, y: 4 }, false, false)).toEqual({ x: 0, y: 4, w: 10, h: 6 });
  });
});

describe('regolazioni pixel', () => {
  it('filtri di default non cambiano i pixel', () => {
    const img = makeImage(2, 1, [10, 20, 30, 255]);
    applyPixelAdjustments(img, { ...DEFAULT_FILTERS });
    expect(Array.from(img.data.slice(0, 4))).toEqual([10, 20, 30, 255]);
  });

  it('invert inverte RGB e lascia alpha', () => {
    const img = makeImage(1, 1, [10, 20, 30, 255]);
    applyPixelAdjustments(img, { ...DEFAULT_FILTERS, invert: true });
    expect(Array.from(img.data)).toEqual([245, 235, 225, 255]);
  });
});

describe('readIccProfile', () => {
  function iccWithDesc(text: string): ArrayBuffer {
    const descOff = 144;
    const buf = new ArrayBuffer(descOff + 12 + text.length + 1);
    const v = new DataView(buf);
    const put = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
    v.setUint32(0, buf.byteLength);
    v.setUint8(8, 2);
    v.setUint8(9, 0x10);
    put(12, 'mntr');
    put(16, 'RGB ');
    put(36, 'acsp');
    v.setUint32(128, 1);
    put(132, 'desc');
    v.setUint32(136, descOff);
    v.setUint32(140, 12 + text.length + 1);
    put(descOff, 'desc');
    v.setUint32(descOff + 8, text.length + 1);
    put(descOff + 12, text);
    return buf;
  }

  it('legge spazio colore, classe e descrizione', () => {
    const info = readIccProfile(iccWithDesc('Profilo prova'));
    expect(info.colorSpace).toBe('RGB');
    expect(info.deviceClass).toBe('mntr');
    expect(info.description).toBe('Profilo prova');
    expect(info.version).toBe('2.1');
  });

  it('rifiuta un file senza firma acsp', () => {
    expect(() => readIccProfile(new ArrayBuffer(200))).toThrow('acsp');
  });
});
