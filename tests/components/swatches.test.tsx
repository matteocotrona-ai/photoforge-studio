// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SWATCH_GROUPS } from '../../src/components/panels/swatchGroups';
import { SwatchesPanel } from '../../src/components/panels/SwatchesPanel';
import { getState } from '../../src/state/useEditorStore';

afterEach(cleanup);

describe('gruppi di campioni predefiniti come in Photoshop', () => {
  it('hanno i nomi dei gruppi di Photoshop e colori esadecimali validi', () => {
    expect(SWATCH_GROUPS.map((g) => g.name)).toEqual(['RGB', 'Scala di grigio', 'Pastello', 'Chiaro', 'Puro', 'Scuro', 'Più scuro']);
    for (const g of SWATCH_GROUPS) for (const c of g.colors) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    expect(SWATCH_GROUPS[0].colors).toEqual(['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff']);
    const gray = SWATCH_GROUPS[1].colors;
    expect(gray[0]).toBe('#ffffff');
    expect(gray[gray.length - 1]).toBe('#000000');
    expect(SWATCH_GROUPS[4].colors[0]).toBe('#ff0000');
  });
});

describe('pannello Campioni', () => {
  it('le cartelle si aprono con un clic e un campione imposta il colore di primo piano', () => {
    render(<SwatchesPanel />);
    const folder = screen.getByRole('button', { name: /Pastello/ });
    expect(folder.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(folder);
    expect(folder.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: `Campione ${SWATCH_GROUPS[2].colors[3]}` }));
    expect(getState().fg).toBe(SWATCH_GROUPS[2].colors[3]);
  });
});
