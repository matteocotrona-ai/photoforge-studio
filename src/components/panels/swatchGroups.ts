/**
 * Gruppi di campioni predefiniti, con gli stessi nomi delle cartelle del pannello Campioni di Photoshop.
 * Le serie di colore usano 12 tonalità a passi di 30° (rosso, arancio, giallo, …) a luminosità diverse.
 */

export interface SwatchGroup {
  name: string;
  colors: string[];
}

const hex = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');

/** HSL (h in gradi, s e l 0..1) -> "#rrggbb". */
export function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
}

const HUES = Array.from({ length: 12 }, (_, i) => i * 30);
const series = (s: number, l: number) => HUES.map((h) => hslToHex(h, s, l));

export const SWATCH_GROUPS: SwatchGroup[] = [
  { name: 'RGB', colors: ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff'] },
  { name: 'Scala di grigio', colors: Array.from({ length: 11 }, (_, i) => `#${hex(255 - i * 25.5).repeat(3)}`) },
  { name: 'Pastello', colors: series(0.6, 0.84) },
  { name: 'Chiaro', colors: series(1, 0.72) },
  { name: 'Puro', colors: series(1, 0.5) },
  { name: 'Scuro', colors: series(1, 0.32) },
  { name: 'Più scuro', colors: series(1, 0.18) },
];
