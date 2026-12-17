// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { DOC_PRESETS, createNewDocument } from '../../src/components/modals/documentPresets';
import { getState } from '../../src/state/useEditorStore';
import { rgbaAt } from '../helpers/editor';

describe('nuovo documento', () => {
  it('ha i preset richiesti dalla specifica', () => {
    const sizes = Object.fromEntries(DOC_PRESETS.map((p) => [p.label, `${p.width}×${p.height}`]));
    expect(sizes).toMatchObject({ '1080p': '1920×1080', '4K': '3840×2160', Quadrato: '1080×1080', 'A4 (300 ppi)': '2480×3508' });
  });

  it('crea il documento con profilo, sfondo e nome scelti', () => {
    createNewDocument({ name: 'Locandina', width: 40, height: 30, profile: 'cmyk-sim', background: 'black' });
    const d = getState().doc;
    expect([d.name, d.width, d.height, d.colorProfile, d.softProof]).toEqual(['Locandina', 40, 30, 'cmyk-sim', true]);
    expect(rgbaAt(d.layers[0].canvas, 5, 5)).toEqual([0, 0, 0, 255]);
    expect(getState().history).toHaveLength(1);
  });

  it('lo sfondo trasparente lascia il livello vuoto e "Colore di sfondo" usa il colore di sfondo corrente', () => {
    createNewDocument({ name: 'A', width: 10, height: 10, profile: 'srgb', background: 'transparent' });
    expect(rgbaAt(getState().doc.layers[0].canvas, 2, 2)[3]).toBe(0);
    getState().setBg('#336699');
    createNewDocument({ name: 'B', width: 10, height: 10, profile: 'srgb', background: 'bg' });
    expect(rgbaAt(getState().doc.layers[0].canvas, 2, 2)).toEqual([0x33, 0x66, 0x99, 255]);
  });

  it('dimensioni fuori dai limiti vengono rifiutate con un messaggio', () => {
    expect(() => createNewDocument({ name: 'X', width: 0, height: 10, profile: 'srgb', background: 'white' })).toThrow(/1 e 8192/);
  });
});
