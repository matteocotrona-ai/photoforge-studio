// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { InlineRename } from '../../src/components/ui/InlineRename';

afterEach(cleanup);

// Chrome emette blur quando rimuove il campo col focus: qui blur arriva nello stesso ciclo di Esc/Invio
describe('InlineRename', () => {
  it('Esc annulla anche se poi arriva il blur', () => {
    const calls: (string | null)[] = [];
    const { getByRole } = render(<InlineRename value="Livello 1" onDone={(v) => calls.push(v)} />);
    const input = getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Foo' } });
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(calls).toEqual([null]);
  });

  it('Invio conferma una sola volta', () => {
    const calls: (string | null)[] = [];
    const { getByRole } = render(<InlineRename value="Livello 1" onDone={(v) => calls.push(v)} />);
    const input = getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Foo' } });
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(calls).toEqual(['Foo']);
  });
});
