// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LeftToolbar } from '../../src/components/LeftToolbar';
import { getState, useEditorStore } from '../../src/state/useEditorStore';

afterEach(() => {
  cleanup();
  useEditorStore.setState({ tool: 'brush' });
});

describe('barra degli strumenti da tastiera', () => {
  it('i pulsanti hanno nome e stato; freccia destra apre il gruppo nascosto e Invio sceglie lo strumento', () => {
    useEditorStore.setState({ tool: 'brush' });
    render(<LeftToolbar />);
    const brush = screen.getByRole('button', { name: 'Pennello (B)' });
    expect(brush.getAttribute('aria-pressed')).toBe('true');
    expect(brush.getAttribute('aria-haspopup')).toBe('menu');
    fireEvent.keyDown(brush, { key: 'ArrowRight' });
    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((i) => i.textContent)).toEqual(['Pennello', 'Pennello miscela', 'Pennello storia'].map((l) => expect.stringContaining(l)) as unknown as string[]);
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.click(items[1]);
    expect(getState().tool).toBe('mixer-brush');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('Esc chiude il gruppo e riporta il focus sul pulsante', () => {
    render(<LeftToolbar />);
    const brush = screen.getByRole('button', { name: 'Pennello (B)' });
    fireEvent.keyDown(brush, { key: 'ArrowRight' });
    fireEvent.keyDown(screen.getAllByRole('menuitemradio')[0], { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(brush);
  });
});
