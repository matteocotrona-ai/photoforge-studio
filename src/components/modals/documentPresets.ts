import type { ColorProfile } from '../../types/document';
import { MAX_SIDE } from '../../io/imageIO';
import { createDocument } from '../../state/docFactory';
import { getState } from '../../state/useEditorStore';

/** Preset e creazione del nuovo documento (logica separata dalla finestra, per poterla verificare). */

export interface DocPreset {
  label: string;
  width: number;
  height: number;
  note: string;
}

export const DOC_PRESETS: DocPreset[] = [
  { label: '1080p', width: 1920, height: 1080, note: 'Full HD, video e schermi' },
  { label: '4K', width: 3840, height: 2160, note: 'Ultra HD' },
  { label: 'Quadrato', width: 1080, height: 1080, note: 'Post per i social' },
  { label: 'A4 (300 ppi)', width: 2480, height: 3508, note: 'Stampa 210×297 mm' },
];

export type NewBackground = 'white' | 'black' | 'bg' | 'transparent';

export const PROFILES: { value: ColorProfile; label: string }[] = [
  { value: 'srgb', label: 'sRGB IEC61966-2.1' },
  { value: 'display-p3', label: 'Display P3' },
  { value: 'cmyk-sim', label: 'Simulazione CMYK (prova colori)' },
];

export interface NewDocumentSettings {
  name: string;
  width: number;
  height: number;
  profile: ColorProfile;
  background: NewBackground;
}

/** Crea e apre il documento; lancia un errore leggibile se le dimensioni non sono valide. */
export function createNewDocument(o: NewDocumentSettings): void {
  const w = Math.round(o.width);
  const h = Math.round(o.height);
  if (!(w >= 1 && h >= 1 && w <= MAX_SIDE && h <= MAX_SIDE)) {
    throw new Error(`Larghezza e altezza devono essere tra 1 e ${MAX_SIDE} pixel.`);
  }
  const s = getState();
  const fill = o.background === 'white' ? '#ffffff' : o.background === 'black' ? '#000000' : o.background === 'bg' ? s.bg : 'transparent';
  const doc = createDocument(o.name.trim() || 'Senza titolo-1', w, h, o.profile, fill);
  s.loadDocument(doc, 'Nuovo documento');
  s.fitToScreen();
}
