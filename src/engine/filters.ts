import type { LayerFilters } from '../types/document';
import { DEFAULT_FILTERS } from '../types/document';
import { createCanvas, ctx2d } from './canvasUtils';

export function isDefaultFilters(f: LayerFilters): boolean {
  return (Object.keys(DEFAULT_FILTERS) as (keyof LayerFilters)[]).every((k) => f[k] === DEFAULT_FILTERS[k]);
}

/** Box blur separabile su un buffer a canale singolo (Float32). */
function blurChannel(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const div = r * 2 + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[row + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc / div;
      const add = Math.min(w - 1, x + r + 1);
      const rem = Math.max(0, x - r);
      acc += src[row + add] - src[row + rem];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / div;
      const add = Math.min(h - 1, y + r + 1);
      const rem = Math.max(0, y - r);
      acc += tmp[add * w + x] - tmp[rem * w + x];
    }
  }
  return out;
}

/**
 * Sfocatura approssimata gaussiana (3 passate di box blur) in spazio premoltiplicato,
 * per evitare aloni scuri ai bordi trasparenti.
 */
export function gaussianBlurImageData(img: ImageData, radius: number): ImageData {
  const { width: w, height: h, data } = img;
  if (radius < 0.5) return img;
  const n = w * h;
  const ch: Float32Array[] = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const a = data[i * 4 + 3] / 255;
    ch[0][i] = data[i * 4] * a;
    ch[1][i] = data[i * 4 + 1] * a;
    ch[2][i] = data[i * 4 + 2] * a;
    ch[3][i] = data[i * 4 + 3];
  }
  const r = Math.max(1, Math.round(radius / 1.7));
  for (let c = 0; c < 4; c++) {
    let b = ch[c];
    for (let pass = 0; pass < 3; pass++) b = blurChannel(b, w, h, r);
    ch[c] = b;
  }
  const out = new ImageData(w, h);
  const o = out.data;
  for (let i = 0; i < n; i++) {
    const a = ch[3][i];
    const inv = a > 0 ? 255 / a : 0;
    o[i * 4] = ch[0][i] * inv;
    o[i * 4 + 1] = ch[1][i] * inv;
    o[i * 4 + 2] = ch[2][i] * inv;
    o[i * 4 + 3] = a;
  }
  return out;
}

/** Sfocatura di una maschera a canale singolo (0..255). */
export function blurMask(mask: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  if (radius < 0.5) return mask;
  let f: Float32Array = new Float32Array(mask.length);
  for (let i = 0; i < mask.length; i++) f[i] = mask[i];
  const r = Math.max(1, Math.round(radius / 1.7));
  for (let p = 0; p < 3; p++) f = blurChannel(f, w, h, r);
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) out[i] = f[i];
  return out;
}

const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Applica in loco le regolazioni pixel-per-pixel. */
export function applyPixelAdjustments(img: ImageData, f: LayerFilters): void {
  const d = img.data;
  const { width: w, height: h } = img;
  const bright = f.brightness * 1.5;
  const cf = (259 * (f.contrast * 2.55 + 255)) / (255 * (259 - f.contrast * 2.55));
  const sat = 1 + f.saturation / 100;
  const vib = f.vibrance / 100;
  const sepia = f.sepia / 100;
  const gray = f.grayscale / 100;
  const hueRad = (f.hue * Math.PI) / 180;
  const cosH = Math.cos(hueRad);
  const sinH = Math.sin(hueRad);
  // matrice di rotazione della tinta (spazio luminanza preservata)
  const m = [
    0.213 + cosH * 0.787 - sinH * 0.213,
    0.715 - cosH * 0.715 - sinH * 0.715,
    0.072 - cosH * 0.072 + sinH * 0.928,
    0.213 - cosH * 0.213 + sinH * 0.143,
    0.715 + cosH * 0.285 + sinH * 0.14,
    0.072 - cosH * 0.072 - sinH * 0.283,
    0.213 - cosH * 0.213 - sinH * 0.787,
    0.715 - cosH * 0.715 + sinH * 0.715,
    0.072 + cosH * 0.928 + sinH * 0.072,
  ];
  const vig = f.vignette / 100;
  const cx = w / 2;
  const cy = h / 2;
  const maxD = Math.hypot(cx, cy);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] === 0) continue;
      let r = d[i];
      let g = d[i + 1];
      let b = d[i + 2];
      if (bright) {
        r += bright;
        g += bright;
        b += bright;
      }
      if (f.contrast) {
        r = cf * (r - 128) + 128;
        g = cf * (g - 128) + 128;
        b = cf * (b - 128) + 128;
      }
      if (f.hue) {
        const nr = r * m[0] + g * m[1] + b * m[2];
        const ng = r * m[3] + g * m[4] + b * m[5];
        const nb = r * m[6] + g * m[7] + b * m[8];
        r = nr;
        g = ng;
        b = nb;
      }
      if (f.saturation) {
        const l = lum(r, g, b);
        r = l + (r - l) * sat;
        g = l + (g - l) * sat;
        b = l + (b - l) * sat;
      }
      if (vib) {
        const mx = Math.max(r, g, b);
        const avg = (r + g + b) / 3;
        const amt = ((Math.abs(mx - avg) * 2) / 255) * -vib * 3;
        const k = vib > 0 ? vib * (1 - Math.min(1, Math.abs(amt))) : vib;
        const l = lum(r, g, b);
        r = l + (r - l) * (1 + k);
        g = l + (g - l) * (1 + k);
        b = l + (b - l) * (1 + k);
      }
      if (sepia) {
        const sr = r * 0.393 + g * 0.769 + b * 0.189;
        const sg = r * 0.349 + g * 0.686 + b * 0.168;
        const sb = r * 0.272 + g * 0.534 + b * 0.131;
        r += (sr - r) * sepia;
        g += (sg - g) * sepia;
        b += (sb - b) * sepia;
      }
      if (gray) {
        const l = lum(r, g, b);
        r += (l - r) * gray;
        g += (l - g) * gray;
        b += (l - b) * gray;
      }
      if (f.invert) {
        r = 255 - r;
        g = 255 - g;
        b = 255 - b;
      }
      if (f.threshold > 0) {
        const v = lum(r, g, b) >= f.threshold ? 255 : 0;
        r = g = b = v;
      }
      if (vig) {
        const dd = Math.hypot(x - cx, y - cy) / maxD;
        const k = 1 - vig * Math.pow(Math.max(0, dd - 0.25) / 0.75, 1.6);
        r *= k;
        g *= k;
        b *= k;
      }
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
    }
  }
}

/** Nitidezza tramite maschera di contrasto (unsharp mask). */
export function sharpenImageData(img: ImageData, amount: number): ImageData {
  const blurred = gaussianBlurImageData(img, 1.6);
  const out = new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
  const k = (amount / 100) * 2;
  const d = out.data;
  const b = blurred.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = d[i] + (d[i] - b[i]) * k;
    d[i + 1] = d[i + 1] + (d[i + 1] - b[i + 1]) * k;
    d[i + 2] = d[i + 2] + (d[i + 2] - b[i + 2]) * k;
  }
  return out;
}

/** Restituisce un nuovo canvas con tutti i filtri applicati (non distruttivo). */
export function applyFilters(src: HTMLCanvasElement, f: LayerFilters): HTMLCanvasElement {
  const out = createCanvas(src.width, src.height);
  const ctx = ctx2d(out);
  let img = ctx2d(src).getImageData(0, 0, src.width, src.height);
  if (f.blur > 0) img = gaussianBlurImageData(img, f.blur);
  if (f.sharpen > 0) img = sharpenImageData(img, f.sharpen);
  applyPixelAdjustments(img, f);
  ctx.putImageData(img, 0, 0);
  return out;
}

/** Applica filtri direttamente a un ImageData (usato dal batch). */
export function applyFiltersToImageData(img: ImageData, f: LayerFilters): ImageData {
  let out = new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
  if (f.blur > 0) out = gaussianBlurImageData(out, f.blur);
  if (f.sharpen > 0) out = sharpenImageData(out, f.sharpen);
  applyPixelAdjustments(out, f);
  return out;
}

export const FILTER_LABELS: { key: keyof LayerFilters; label: string; min: number; max: number; step?: number }[] = [
  { key: 'brightness', label: 'Esposizione / Luminosità', min: -100, max: 100 },
  { key: 'contrast', label: 'Contrasto', min: -100, max: 100 },
  { key: 'saturation', label: 'Saturazione', min: -100, max: 100 },
  { key: 'vibrance', label: 'Vividezza', min: -100, max: 100 },
  { key: 'hue', label: 'Tonalità (Hue)', min: -180, max: 180 },
  { key: 'blur', label: 'Sfocatura gaussiana', min: 0, max: 40, step: 0.5 },
  { key: 'sharpen', label: 'Nitidezza', min: 0, max: 100 },
  { key: 'sepia', label: 'Seppia', min: 0, max: 100 },
  { key: 'grayscale', label: 'Scala di grigi', min: 0, max: 100 },
  { key: 'threshold', label: 'Soglia (0 = off)', min: 0, max: 255 },
  { key: 'vignette', label: 'Vignettatura', min: 0, max: 100 },
];
