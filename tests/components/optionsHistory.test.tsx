// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ArtboardOptions } from '../../src/components/options/ArtboardOptions';
import { TextOptions } from '../../src/components/options/VectorOptions';
import { createTextLayer, textDataFromSettings } from '../../src/state/docFactory';
import { insertLayer } from '../../src/state/layerActions';
import { getState } from '../../src/state/useEditorStore';
import { setupDoc } from '../helpers/editor';

afterEach(cleanup);

function typeInto(input: HTMLInputElement, text: string) {
  let acc = '';
  for (const ch of text) {
    acc += ch;
    fireEvent.change(input, { target: { value: acc } });
  }
}

describe('barra opzioni: un solo passo di storia per modifica', () => {
  it('digitare la larghezza della tavola registra un passo solo alla conferma', () => {
    setupDoc(20, 20);
    const n = getState().history.length;
    const { getAllByRole } = render(<ArtboardOptions />);
    const width = getAllByRole('spinbutton')[0] as HTMLInputElement;
    typeInto(width, '1920');
    expect(getState().doc.artboards[0].width).toBe(1920);
    fireEvent.blur(width);
    expect(getState().history.length).toBe(n + 1);
  });

  it('rinominare la tavola registra un passo solo alla conferma', () => {
    setupDoc(20, 20);
    const n = getState().history.length;
    const { getByDisplayValue } = render(<ArtboardOptions />);
    const name = getByDisplayValue(getState().doc.artboards[0].name) as HTMLInputElement;
    typeInto(name, 'Copertina');
    fireEvent.blur(name);
    expect(getState().doc.artboards[0].name).toBe('Copertina');
    expect(getState().history.length).toBe(n + 1);
  });

  it('trascinare il colore del testo registra un passo solo al rilascio', () => {
    setupDoc(100, 100);
    const s = getState();
    const layer = createTextLayer(textDataFromSettings(s.settings, '#000000', 'Ciao'), 10, 10, s.doc.artboards[0]);
    insertLayer(layer, s.activeLayerId, 'Testo');
    const n = getState().history.length;
    const { container } = render(<TextOptions />);
    const color = container.querySelector('input[type="color"]') as HTMLInputElement;
    for (const c of ['#110000', '#220000', '#330000']) fireEvent.input(color, { target: { value: c } });
    fireEvent.change(color, { target: { value: '#330000' } });
    expect(getState().doc.layers.at(-1)?.text?.color).toBe('#330000');
    expect(getState().history.length).toBe(n + 1);
  });
});
