// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MenuBar, type MenuDef } from '../../src/components/ui/MenuBar';
import { Modal } from '../../src/components/ui/Modal';

afterEach(cleanup);

const calls: string[] = [];
const MENUS: MenuDef[] = [
  { label: 'File', items: () => [{ label: 'Nuovo…', shortcut: 'Ctrl+N', action: () => calls.push('nuovo') }, { separator: true }, { label: 'Chiudi', disabled: true, action: () => calls.push('chiudi') }, { label: 'Esporta…', action: () => calls.push('esporta') }] },
  { label: 'Modifica', items: () => [{ label: 'Annulla', action: () => calls.push('annulla') }, { label: 'Griglia', checked: true, action: () => calls.push('griglia') }] },
];

describe('barra dei menu da tastiera', () => {
  it('ha i ruoli menubar/menu e si usa con le frecce, saltando le voci disattivate', () => {
    render(<MenuBar menus={MENUS} />);
    expect(screen.getByRole('menubar')).toBeTruthy();
    const file = screen.getByRole('menuitem', { name: 'File' });
    fireEvent.keyDown(file, { key: 'ArrowDown' });
    expect(file.getAttribute('aria-expanded')).toBe('true');
    const items = screen.getAllByRole('menuitem').filter((m) => m.closest('[role="menu"]'));
    expect(document.activeElement?.textContent).toContain('Nuovo');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toContain('Esporta');
    expect(items.length).toBe(3);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(screen.getByRole('menuitemcheckbox', { name: /Griglia/ }).getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement?.textContent).toContain('Annulla');
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    fireEvent.click(document.activeElement!);
    expect(calls).toContain('annulla');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('Esc chiude il menu e riporta il focus sul titolo', () => {
    render(<MenuBar menus={MENUS} />);
    const file = screen.getByRole('menuitem', { name: 'File' });
    fireEvent.keyDown(file, { key: 'Enter' });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(file);
  });
});

describe('finestra modale', () => {
  it('Tab e Maiusc+Tab restano dentro la finestra', () => {
    render(
      <Modal title="Prova" onClose={() => undefined} footer={<button>OK</button>}>
        <input aria-label="Larghezza" />
      </Modal>,
    );
    const field = screen.getByLabelText('Larghezza');
    const ok = screen.getByRole('button', { name: 'OK' });
    expect(document.activeElement).toBe(field);
    ok.focus();
    fireEvent.keyDown(ok, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Chiudi' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(ok);
  });
});

describe('barra dei menu col mouse', () => {
  it('Esc chiude un menu aperto col clic anche se il focus non è nella barra', () => {
    render(<MenuBar menus={MENUS} />);
    fireEvent.click(screen.getByRole('menuitem', { name: 'File' }));
    expect(screen.getByRole('menu')).toBeTruthy();
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
