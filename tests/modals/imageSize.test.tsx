// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createNewDocument } from '../../src/components/modals/documentPresets';
import { ImageSizeModal } from '../../src/components/modals/ImageSizeModal';

afterEach(cleanup);

describe('Dimensione immagine come in Photoshop', () => {
  it('mostra l’anteprima e il peso in memoria, con il valore precedente dopo una modifica', () => {
    createNewDocument({ name: 'Foto', width: 1280, height: 720, profile: 'srgb', background: 'white' });
    render(<ImageSizeModal mode="image" />);
    expect(screen.getByRole('img', { name: 'Anteprima del documento' })).toBeTruthy();
    expect(screen.getByText('2,64 MB')).toBeTruthy();
    const width = screen.getByRole('spinbutton', { name: 'Larghezza' });
    fireEvent.change(width, { target: { value: '640' } });
    expect(screen.getByText('0,66 MB (era 2,64 MB)')).toBeTruthy();
  });
});
