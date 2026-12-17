import { pasteFromSystem } from '../io/imageIO';
import { doPaste } from '../state/editActions';
import { getState } from '../state/useEditorStore';

/** Decisioni delle scorciatoie separate dall'hook React, così da poterle verificare. */

/**
 * Ctrl/Cmd premuto come comando. Su Windows AltGr arriva come Ctrl+Alt: con le tastiere italiane
 * AltGr+è / AltGr++ digitano "[" e "]", che devono restare scorciatoie del pennello.
 */
export function isCommand(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && !e.getModifierState?.('AltGraph');
}

/**
 * Incolla. La copia interna scrive anche negli appunti di sistema, quindi se l'utente non ha lasciato
 * la finestra dopo la copia (`lastBlurAt` precedente) gli appunti interni sono i più recenti e vanno
 * incollati sul posto. Se l'immagine di sistema non si legge si ripiega sugli appunti interni.
 */
export async function routePaste(e: ClipboardEvent, lastBlurAt: number): Promise<void> {
  const s = getState();
  if (s.clipboard && s.clipboardAt > lastBlurAt) {
    doPaste();
    return;
  }
  try {
    if (await pasteFromSystem(e)) return;
  } catch (err) {
    if (s.clipboard) s.toast('warning', `Immagine degli appunti di sistema non leggibile: incollata l’ultima copia interna. (${err instanceof Error ? err.message : String(err)})`);
    else {
      s.toast('error', `Immagine degli appunti di sistema non leggibile: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
  }
  doPaste();
}

interface KeyboardLock {
  lock?: (codes?: string[]) => Promise<void>;
  unlock?: () => void;
}

/**
 * Tasto F: schermo intero, come le modalità schermo di Photoshop. A schermo intero il blocco della
 * tastiera (dove supportato) restituisce all'editor Ctrl+N, Ctrl+T e Ctrl+W, che il browser riserva.
 */
export async function toggleFullScreen(): Promise<void> {
  const s = getState();
  const kb = (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;
  if (document.fullscreenElement) {
    kb?.unlock?.();
    await document.exitFullscreen();
    return;
  }
  if (!document.documentElement.requestFullscreen) {
    s.toast('info', 'Il browser non consente lo schermo intero in questa pagina.');
    return;
  }
  await document.documentElement.requestFullscreen();
  if (kb?.lock) {
    await kb.lock(['KeyN', 'KeyT', 'KeyW', 'Escape']).catch(() => undefined);
    s.toast('info', 'Schermo intero: Ctrl+N, Ctrl+T e Ctrl+W ora vanno all’editor. Tieni premuto Esc o premi F per uscire.', undefined, 5000);
  } else {
    s.toast('info', 'Schermo intero: premi F o Esc per uscire.', undefined, 3000);
  }
}
