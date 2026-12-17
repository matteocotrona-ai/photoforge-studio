// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { documentTabLabel } from '../../src/components/DocumentTab';

describe('scheda del documento', () => {
  it('usa la notazione di Photoshop', () => {
    expect(documentTabLabel({ name: 'Senza titolo-1', zoom: 1, layer: 'Livello 1', profile: 'srgb', softProof: false })).toBe('Senza titolo-1 @ 100% (Livello 1, RGB/8)');
    expect(documentTabLabel({ name: 'Poster', zoom: 0.125, layer: null, profile: 'cmyk-sim', softProof: true })).toBe('Poster @ 12.5% (RGB/8/CMYK)');
    expect(documentTabLabel({ name: 'Foto', zoom: 2.004, layer: 'Sfondo', profile: 'display-p3', softProof: false })).toBe('Foto @ 200% (Sfondo, RGB/8 P3)');
  });
});
