import type { ColorProfile } from '../types/document';
import { createCanvas, ctx2d } from './canvasUtils';

/** Gestione / simulazione colore: sRGB, Display P3, simulazione CMYK (soft proof) e lettura header ICC. */

export const PROFILE_LABELS: Record<ColorProfile, string> = {
  srgb: 'sRGB IEC61966-2.1',
  'display-p3': 'Display P3',
  'cmyk-sim': 'Simulazione CMYK (Coated FOGRA39 approx.)',
};

export interface Cmyk {
  c: number;
  m: number;
  y: number;
  k: number;
}

/** Conversione RGB -> CMYK (0..100) con generazione del nero (GCR) e limite d'inchiostro. */
export function rgbToCmyk(r: number, g: number, b: number, gcr = 1, inkLimit = 300): Cmyk {
  const rr = r / 255;
  const gg = g / 255;
  const bb = b / 255;
  const kFull = 1 - Math.max(rr, gg, bb);
  const k = kFull * gcr;
  const denom = 1 - k || 1;
  let c = (1 - rr - k) / denom;
  let m = (1 - gg - k) / denom;
  let y = (1 - bb - k) / denom;
  c = Math.max(0, Math.min(1, c));
  m = Math.max(0, Math.min(1, m));
  y = Math.max(0, Math.min(1, y));
  const total = (c + m + y + k) * 100;
  if (total > inkLimit) {
    const scale = (inkLimit / 100 - k) / (c + m + y);
    c *= scale;
    m *= scale;
    y *= scale;
  }
  return { c: c * 100, m: m * 100, y: y * 100, k: k * 100 };
}

/** Conversione inversa "ideale" CMYK -> RGB (usata dal pannello Colore). */
export function cmykToRgb(c: number, m: number, y: number, k: number): [number, number, number] {
  const kk = k / 100;
  return [255 * (1 - c / 100) * (1 - kk), 255 * (1 - m / 100) * (1 - kk), 255 * (1 - y / 100) * (1 - kk)];
}

// Modello di stampa simulato: carta e inchiostri reali (trasmittanza per canale RGB).
const PAPER: [number, number, number] = [247, 245, 239];
const INKS: [number, number, number][] = [
  [0 / 255, 158 / 255, 224 / 255], // Ciano
  [228 / 255, 0 / 255, 124 / 255], // Magenta
  [255 / 255, 236 / 255, 0 / 255], // Giallo
  [35 / 255, 31 / 255, 32 / 255], // Nero
];

function dotGain(v: number): number {
  return 1 - Math.pow(1 - v, 1.18);
}

/** Simula l'aspetto stampato di un colore CMYK (0..1) su carta patinata. */
export function simulatePrint(c: number, m: number, y: number, k: number): [number, number, number] {
  const cov = [dotGain(c), dotGain(m), dotGain(y), dotGain(k)];
  const out: [number, number, number] = [PAPER[0], PAPER[1], PAPER[2]];
  for (let i = 0; i < 4; i++) {
    for (let ch = 0; ch < 3; ch++) out[ch] *= 1 - cov[i] * (1 - INKS[i][ch]);
  }
  return out;
}

let proofLUT: Uint8Array | null = null;

/** LUT 64^3 RGB -> RGB simulato (round-trip RGB->CMYK->stampa). */
export function getProofLUT(): Uint8Array {
  if (proofLUT) return proofLUT;
  const lut = new Uint8Array(64 * 64 * 64 * 3);
  // normalizzazione: il bianco carta mappa a bianco (adattamento cromatico relativo), nero ricco come riferimento
  const white = simulatePrint(0, 0, 0, 0);
  let idx = 0;
  for (let r = 0; r < 64; r++) {
    for (let g = 0; g < 64; g++) {
      for (let b = 0; b < 64; b++) {
        const R = (r * 255) / 63;
        const G = (g * 255) / 63;
        const B = (b * 255) / 63;
        const cm = rgbToCmyk(R, G, B, 0.85, 300);
        const sim = simulatePrint(cm.c / 100, cm.m / 100, cm.y / 100, cm.k / 100);
        lut[idx++] = Math.min(255, (sim[0] / white[0]) * 252);
        lut[idx++] = Math.min(255, (sim[1] / white[1]) * 252);
        lut[idx++] = Math.min(255, (sim[2] / white[2]) * 250);
      }
    }
  }
  proofLUT = lut;
  return lut;
}

/** Applica in loco la simulazione di stampa (soft proof) a un ImageData. */
export function applySoftProof(img: ImageData): void {
  const lut = getProofLUT();
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const li = (((d[i] >> 2) << 12) | ((d[i + 1] >> 2) << 6) | (d[i + 2] >> 2)) * 3;
    d[i] = lut[li];
    d[i + 1] = lut[li + 1];
    d[i + 2] = lut[li + 2];
  }
}

/** Crea un canvas con soft-proof applicato (per anteprima ed esportazione). */
export function proofCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const out = createCanvas(src.width, src.height);
  const ctx = ctx2d(out);
  const img = ctx2d(src).getImageData(0, 0, src.width, src.height);
  applySoftProof(img);
  ctx.putImageData(img, 0, 0);
  return out;
}

/** Indica se un colore RGB esce dal gamut di stampa simulato (avviso gamut). */
export function isOutOfGamut(r: number, g: number, b: number): boolean {
  const lut = getProofLUT();
  const li = (((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2)) * 3;
  const dist = Math.abs(lut[li] - r) + Math.abs(lut[li + 1] - g) + Math.abs(lut[li + 2] - b);
  return dist > 60;
}

/** Ottiene un contesto 2D nello spazio colore del profilo (Display P3 dove supportato). */
export function profileContext(c: HTMLCanvasElement, profile: ColorProfile): CanvasRenderingContext2D {
  if (profile === 'display-p3') {
    try {
      const ctx = c.getContext('2d', { colorSpace: 'display-p3' } as CanvasRenderingContext2DSettings);
      if (ctx) return ctx;
    } catch {
      /* spazio colore non supportato: ripiega su sRGB */
    }
  }
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D non supportato');
  return ctx;
}

export function supportsP3(): boolean {
  try {
    const ctx = document.createElement('canvas').getContext('2d', { colorSpace: 'display-p3' } as CanvasRenderingContext2DSettings);
    const attrs = ctx?.getContextAttributes?.() as { colorSpace?: string } | undefined;
    return attrs?.colorSpace === 'display-p3' && window.matchMedia('(color-gamut: p3)').matches;
  } catch {
    return false;
  }
}

export interface IccInfo {
  description: string;
  colorSpace: string;
  deviceClass: string;
  version: string;
  size: number;
}

/** Legge l'header e il tag 'desc' di un profilo ICC (.icc/.icm). */
export function readIccProfile(buf: ArrayBuffer): IccInfo {
  const v = new DataView(buf);
  if (buf.byteLength < 132) throw new Error('Profilo ICC non valido (troppo corto)');
  const str = (o: number, n: number) => {
    let s = '';
    for (let i = 0; i < n; i++) s += String.fromCharCode(v.getUint8(o + i));
    return s.replace(/\0/g, '').trim();
  };
  if (str(36, 4) !== 'acsp') throw new Error('Firma ICC "acsp" mancante');
  const size = v.getUint32(0);
  const version = `${v.getUint8(8)}.${v.getUint8(9) >> 4}`;
  const deviceClass = str(12, 4);
  const colorSpace = str(16, 4);
  let description = 'Profilo senza nome';
  const tagCount = v.getUint32(128);
  for (let i = 0; i < tagCount; i++) {
    const base = 132 + i * 12;
    if (str(base, 4) !== 'desc') continue;
    const off = v.getUint32(base + 4);
    const type = str(off, 4);
    if (type === 'desc') {
      const len = v.getUint32(off + 8);
      description = str(off + 12, Math.max(0, len - 1));
    } else if (type === 'mluc') {
      const recLen = v.getUint32(off + 20);
      const recOff = v.getUint32(off + 24);
      let s = '';
      for (let j = 0; j < recLen; j += 2) s += String.fromCharCode(v.getUint16(off + recOff + j));
      description = s.replace(/\0/g, '').trim();
    }
  }
  return { description, colorSpace, deviceClass, version, size };
}
