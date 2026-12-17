// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { NumberField } from '../../src/components/ui/Controls';

afterEach(cleanup);

function Harness({ initial, min, max, commits }: { initial: number; min?: number; max?: number; commits: number[] }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <NumberField value={v} min={min} max={max} onChange={setV} onCommit={(x) => commits.push(x)} />
      <output data-testid="value">{v}</output>
    </>
  );
}

function type(input: HTMLInputElement, text: string) {
  let acc = '';
  for (const ch of text) {
    acc += ch;
    fireEvent.change(input, { target: { value: acc } });
  }
}

describe('NumberField', () => {
  it('si può digitare 10 anche con minimo 2 (niente blocco a metà digitazione)', () => {
    const commits: number[] = [];
    const { getByRole, getByTestId } = render(<Harness initial={5} min={2} commits={commits} />);
    const input = getByRole('spinbutton') as HTMLInputElement;
    type(input, '10');
    expect(input.value).toBe('10');
    fireEvent.blur(input);
    expect(getByTestId('value').textContent).toBe('10');
    expect(commits).toEqual([10]);
  });

  it('un valore oltre il massimo viene riportato al massimo anche nel campo', () => {
    const commits: number[] = [];
    const { getByRole, getByTestId } = render(<Harness initial={255} max={255} commits={commits} />);
    const input = getByRole('spinbutton') as HTMLInputElement;
    type(input, '2550');
    fireEvent.blur(input);
    expect(input.value).toBe('255');
    expect(getByTestId('value').textContent).toBe('255');
  });

  it('digitare non registra un passo di storia per tasto: uno solo alla conferma', () => {
    const commits: number[] = [];
    const { getByRole } = render(<Harness initial={0} commits={commits} />);
    const input = getByRole('spinbutton') as HTMLInputElement;
    type(input, '1920');
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.blur(input);
    expect(commits).toEqual([1920]);
  });
});

describe('NumberField, annullamento', () => {
  it('Esc ripristina il valore precedente e non registra nulla', () => {
    const commits: number[] = [];
    const { getByRole, getByTestId } = render(<Harness initial={40} commits={commits} />);
    const input = getByRole('spinbutton') as HTMLInputElement;
    type(input, '75');
    expect(getByTestId('value').textContent).toBe('75');
    fireEvent.keyDown(input, { key: 'Escape' });
    fireEvent.blur(input);
    expect(getByTestId('value').textContent).toBe('40');
    expect(input.value).toBe('40');
    expect(commits).toEqual([]);
  });
});

describe('NumberField, conferma senza modifiche', () => {
  it('riscrivere lo stesso valore non registra un passo', () => {
    const commits: number[] = [];
    const { getByRole } = render(<Harness initial={12} commits={commits} />);
    const input = getByRole('spinbutton') as HTMLInputElement;
    type(input, '12');
    fireEvent.blur(input);
    expect(commits).toEqual([]);
  });
});

describe('NumberField come in Photoshop', () => {
  it('non usa le frecce native del browser e mostra i decimali con la virgola', () => {
    const { getByRole } = render(<Harness initial={61.9} commits={[]} />);
    const input = getByRole('spinbutton') as HTMLInputElement;
    expect(input.type).toBe('text');
    expect(input.value).toBe('61,9');
    expect(input.getAttribute('aria-valuenow')).toBe('61.9');
  });

  it('freccia su/giù cambia di un passo, con Maiusc di dieci; un solo passo di storia alla conferma', () => {
    const commits: number[] = [];
    const { getByRole, getByTestId } = render(<Harness initial={50} max={100} commits={commits} />);
    const input = getByRole('spinbutton') as HTMLInputElement;
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'ArrowUp', shiftKey: true });
    expect(getByTestId('value').textContent).toBe('61');
    fireEvent.keyDown(input, { key: 'ArrowUp', shiftKey: true });
    fireEvent.keyDown(input, { key: 'ArrowUp', shiftKey: true });
    fireEvent.keyDown(input, { key: 'ArrowUp', shiftKey: true });
    fireEvent.keyDown(input, { key: 'ArrowUp', shiftKey: true });
    expect(getByTestId('value').textContent).toBe('100');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(getByTestId('value').textContent).toBe('99');
    expect(commits).toEqual([]);
    fireEvent.blur(input);
    expect(commits).toEqual([99]);
  });

  it('trascinando l’etichetta il valore cambia (cursore "scrubby") e si registra un solo passo', () => {
    const commits: number[] = [];
    function Scrub() {
      const [v, setV] = useState(10);
      return (
        <>
          <NumberField label="Opacità" value={v} min={0} max={100} onChange={setV} onCommit={(x) => commits.push(x)} />
          <output data-testid="value">{v}</output>
        </>
      );
    }
    const { getByText, getByTestId } = render(<Scrub />);
    const label = getByText('Opacità:');
    fireEvent.pointerDown(label, { clientX: 100, pointerId: 1, button: 0 });
    fireEvent.pointerMove(label, { clientX: 112, pointerId: 1 });
    expect(getByTestId('value').textContent).toBe('22');
    fireEvent.pointerMove(label, { clientX: 300, pointerId: 1 });
    expect(getByTestId('value').textContent).toBe('100');
    fireEvent.pointerUp(label, { clientX: 300, pointerId: 1 });
    expect(commits).toEqual([100]);
  });
});

describe('NumberField, decimali digitati', () => {
  it('un valore decimale digitato resta tale anche con passo 1 (es. rotazione 12,5°)', () => {
    const commits: number[] = [];
    const { getByRole, getByTestId } = render(<Harness initial={0} commits={commits} />);
    const input = getByRole('spinbutton') as HTMLInputElement;
    type(input, '12,5');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(getByTestId('value').textContent).toBe('12.5');
    expect(input.value).toBe('12,5');
    expect(commits).toEqual([12.5]);
  });
});
