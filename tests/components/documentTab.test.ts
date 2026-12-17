// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { documentTabLabel } from '../../src/components/DocumentTab';

describe('scheda del documento', () => {
  it('usa la notazione di Photoshop', () => {
    expect(documentTabLabel({ name: 'Senza titolo-1', zoom: 1, layer: 'Livello 1', profile: 'srgb', softProof: false })).toBe('Senza titolo-1 @ 100% (Livello 1, RGB/8)');
    expect(documentTabLabel({ name: 'Poster', zoom: 0.125, layer: null, profile: 'cmyk-sim', softProof: true })).toBe('Poster @ 12,5% (RGB/8/CMYK)');
    expect(documentTabLabel({ name: 'Foto', zoom: 2.004, layer: 'Sfondo', profile: 'display-p3', softProof: false })).toBe('Foto @ 200% (Sfondo, RGB/8 P3)');
  });
});

describe('percentuali di zoom', () => {
  it('usano la virgola decimale e una cifra sotto il 100%, come Photoshop in italiano', async () => {
    const { formatZoom } = await import('../../src/components/format');
    expect(formatZoom(0.619)).toBe('61,9%');
    expect(formatZoom(0.5)).toBe('50%');
    expect(formatZoom(1)).toBe('100%');
    expect(formatZoom(2.004)).toBe('200%');
    expect(formatZoom(0.0625)).toBe('6,25%');
    expect(formatZoom(0.6667)).toBe('66,7%');
  });
});
