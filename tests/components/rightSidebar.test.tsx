// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RightSidebar } from '../../src/components/RightSidebar';
import { openPanel } from '../../src/state/panels';
import { getState } from '../../src/state/useEditorStore';
import { addRectLayer, setupDoc } from '../helpers/editor';

afterEach(cleanup);

describe('area pannelli', () => {
  it('su uno schermo stretto (telefono in verticale) parte compressa in icone', () => {
    setupDoc();
    const width = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    try {
      render(<RightSidebar />);
      expect(screen.getByRole('complementary', { name: 'Pannelli (compressi)' })).toBeTruthy();
      act(() => openPanel('layers'));
      expect(screen.getByRole('tab', { name: 'Livelli' })).toBeTruthy();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    }
  });

  it('ogni scheda si apre senza errori', () => {
    setupDoc();
    render(<RightSidebar />);
    for (const name of ['Campioni', 'Colore', 'Cronologia', 'Regolazioni', 'Tracciati', 'Cartella', 'Livelli']) {
      fireEvent.click(screen.getByRole('tab', { name }));
      expect(screen.getByRole('tab', { name }).getAttribute('aria-selected')).toBe('true');
    }
    expect(screen.getAllByText('Livello 1').length).toBeGreaterThan(0);
  });

  it('una richiesta dal menu riapre i pannelli compressi anche sulla stessa scheda', () => {
    setupDoc();
    render(<RightSidebar />);
    fireEvent.click(screen.getByRole('button', { name: 'Comprimi i pannelli in icone' }));
    expect(screen.queryByRole('tab', { name: 'Livelli' })).toBeNull();
    act(() => openPanel('layers'));
    expect(screen.getByRole('tab', { name: 'Livelli' })).toBeTruthy();
  });

  it('un cursore di regolazione registra un solo passo al rilascio', () => {
    setupDoc();
    render(<RightSidebar />);
    const n = getState().history.length;
    const slider = screen.getAllByRole('slider').find((el) => el.getAttribute('type') === 'range')!;
    for (const v of ['10', '20', '30']) fireEvent.change(slider, { target: { value: v } });
    fireEvent.pointerUp(slider);
    expect(getState().doc.layers[0].filters.brightness).toBe(30);
    expect(getState().history.length).toBe(n + 1);
    fireEvent.pointerUp(slider);
    expect(getState().history.length).toBe(n + 1);
  });

  it('l’opacità del livello digitata registra un passo alla conferma', () => {
    setupDoc();
    addRectLayer('Sopra', '#00f', { x: 0, y: 0, w: 4, h: 4 });
    render(<RightSidebar />);
    const n = getState().history.length;
    const field = screen.getByRole('spinbutton', { name: 'Opacità del livello' });
    fireEvent.change(field, { target: { value: '5' } });
    fireEvent.change(field, { target: { value: '50' } });
    fireEvent.blur(field);
    expect(getState().activeLayer()?.opacity).toBe(0.5);
    expect(getState().history.length).toBe(n + 1);
  });

  it('la Cronologia mostra gli stati e torna a uno precedente', () => {
    setupDoc();
    addRectLayer('Sopra', '#00f', { x: 0, y: 0, w: 4, h: 4 });
    render(<RightSidebar />);
    fireEvent.click(screen.getByRole('tab', { name: 'Cronologia' }));
    fireEvent.click(screen.getByText('Test'));
    expect(getState().doc.layers).toHaveLength(1);
  });
});
