// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useKeyboardShortcuts } from '../../src/hooks/useKeyboardShortcuts';
import { getState, useEditorStore } from '../../src/state/useEditorStore';

function Host() {
  useKeyboardShortcuts();
  return null;
}

afterEach(() => {
  cleanup();
  useEditorStore.setState({ modal: null });
});

const press = (code: string, key: string) =>
  window.dispatchEvent(new KeyboardEvent('keydown', { code, key, ctrlKey: true, altKey: true, bubbles: true }));

describe('scorciatoie del menu Immagine', () => {
  it('Ctrl+Alt+I apre Dimensione immagine, Ctrl+Alt+C Dimensione quadro (non copia)', () => {
    render(<Host />);
    press('KeyI', 'i');
    expect(getState().modal).toBe('image-size');
    useEditorStore.setState({ modal: null });
    const clip = getState().clipboardAt;
    press('KeyC', 'c');
    expect(getState().modal).toBe('canvas-size');
    expect(getState().clipboardAt).toBe(clip);
  });
});
