// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isCommand, routePaste } from '../../src/hooks/shortcutRouting';
import { createCanvas, ctx2d } from '../../src/engine/canvasUtils';
import { getState, useEditorStore } from '../../src/state/useEditorStore';
import { setupDoc } from '../helpers/editor';

function key(init: KeyboardEventInit & { altGraph?: boolean }): KeyboardEvent {
  const e = new KeyboardEvent('keydown', init);
  Object.defineProperty(e, 'getModifierState', { value: (k: string) => k === 'AltGraph' && !!init.altGraph });
  return e;
}

function clipboardWithImage(): ClipboardEvent {
  const c = createCanvas(3, 3);
  ctx2d(c).fillRect(0, 0, 3, 3);
  const bin = atob(c.toDataURL('image/png').split(',')[1]);
  const file = new File([Uint8Array.from(bin, (ch) => ch.charCodeAt(0))], 'image.png', { type: 'image/png' });
  const e = new Event('paste') as ClipboardEvent;
  Object.defineProperty(e, 'clipboardData', { value: { items: [{ type: 'image/png', getAsFile: () => file }] } });
  return e;
}

describe('scorciatoie', () => {
  it('AltGr (Ctrl+Alt su Windows) non è un comando: AltGr+è digita "[" e cambia il pennello', () => {
    expect(isCommand(key({ key: '[', ctrlKey: true, altKey: true, altGraph: true }))).toBe(false);
    expect(isCommand(key({ key: 'z', ctrlKey: true }))).toBe(true);
    expect(isCommand(key({ key: 'z', metaKey: true }))).toBe(true);
  });

  it('dopo una copia interna Ctrl+V incolla sul posto, non l’immagine di sistema al centro', async () => {
    setupDoc(20, 20);
    useEditorStore.setState({ clipboard: { canvas: createCanvas(4, 4), x: 7, y: 9 }, clipboardAt: Date.now() });
    await routePaste(clipboardWithImage(), 0);
    const top = getState().doc.layers.at(-1);
    expect(top?.name).toBe('Livello incollato');
    expect([top?.x, top?.y]).toEqual([7, 9]);
  });

  it("se si è passati a un'altra app dopo la copia, vince l'immagine di sistema", async () => {
    setupDoc(20, 20);
    useEditorStore.setState({ clipboard: { canvas: createCanvas(4, 4), x: 7, y: 9 }, clipboardAt: 1 });
    await routePaste(clipboardWithImage(), 2);
    expect(getState().doc.layers.at(-1)?.name).toBe('Immagine incollata');
  });

  it("un'immagine di sistema illeggibile ripiega sugli appunti interni con un avviso", async () => {
    setupDoc(20, 20);
    useEditorStore.setState({ clipboard: { canvas: createCanvas(4, 4), x: 1, y: 1 }, clipboardAt: 1 });
    const bad = new Event('paste') as ClipboardEvent;
    const broken = new File([new Uint8Array([1, 2, 3])], 'x.png', { type: 'image/png' });
    Object.defineProperty(bad, 'clipboardData', { value: { items: [{ type: 'image/png', getAsFile: () => broken }] } });
    await routePaste(bad, 2);
    expect(getState().doc.layers.at(-1)?.name).toBe('Livello incollato');
    expect(getState().toasts.some((t) => t.kind === 'warning')).toBe(true);
  });
});
