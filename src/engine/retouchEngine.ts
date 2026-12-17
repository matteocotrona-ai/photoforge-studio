import type { ToneRange } from '../types/tools';
import { tipFalloff } from './brushEngine';
import { createCanvas, ctx2d } from './canvasUtils';
import { gaussianBlurImageData } from './filters';

/** Operazioni pixel locali per gli strumenti di ritocco (sfoca, scherma, brucia, spugna, correttivo). */

export interface DabRegion {
  x0: number;
  y0: number;
  w: number;
  h: number;
}

export function dabRegion(target: HTMLCanvasElement, cx: number, cy: number, r: number, pad = 0): DabRegion | null {
  const x0 = Math.max(0, Math.floor(cx - r - pad));
  const y0 = Math.max(0, Math.floor(cy - r - pad));
  const x1 = Math.min(target.width, Math.ceil(cx + r + pad));
  const y1 = Math.min(target.height, Math.ceil(cy + r + pad));
  if (x1 <= x0 || y1 <= y0) return null;
  return { x0, y0, w: x1 - x0, h: y1 - y0 };
}

/** Pesi selezione per una regione (0..1), o null se nessuna selezione. */
export function selectionWeights(selLocal: HTMLCanvasElement | null, reg: DabRegion): Float32Array | null {
  if (!selLocal) return null;
  const d = ctx2d(selLocal).getImageData(reg.x0, reg.y0, reg.w, reg.h).data;
  const out = new Float32Array(reg.w * reg.h);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] / 255;
  return out;
}

type PixelFn = (r: number, g: number, b: number, k: number) => [number, number, number];

/** Applica una funzione pixel pesata dalla punta del pennello. */
export function pixelDab(
  target: HTMLCanvasElement,
  cx: number,
  cy: number,
  size: number,
  hardness: number,
  strength: number,
  selLocal: HTMLCanvasElement | null,
  fn: PixelFn,
): void {
  const r = size / 2;
  const reg = dabRegion(target, cx, cy, r);
  if (!reg) return;
  const ctx = ctx2d(target);
  const img = ctx.getImageData(reg.x0, reg.y0, reg.w, reg.h);
  const sw = selectionWeights(selLocal, reg);
  const d = img.data;
  for (let y = 0; y < reg.h; y++) {
    for (let x = 0; x < reg.w; x++) {
      const t = Math.hypot(reg.x0 + x + 0.5 - cx, reg.y0 + y + 0.5 - cy) / r;
      let k = tipFalloff(t, hardness) * strength;
      if (sw) k *= sw[y * reg.w + x];
      if (k <= 0) continue;
      const i = (y * reg.w + x) * 4;
      if (d[i + 3] === 0) continue;
      const [nr, ng, nb] = fn(d[i], d[i + 1], d[i + 2], k);
      d[i] = nr;
      d[i + 1] = ng;
      d[i + 2] = nb;
    }
  }
  ctx.putImageData(img, reg.x0, reg.y0);
}

function rangeWeight(l: number, range: ToneRange): number {
  if (range === 'shadows') return (1 - l) * (1 - l);
  if (range === 'highlights') return l * l;
  return 4 * l * (1 - l);
}

export const dodgeFn =
  (exposure: number, range: ToneRange): PixelFn =>
  (r, g, b, k) => {
    const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const a = exposure * rangeWeight(l, range) * k * 0.35;
    return [r + (255 - r) * a, g + (255 - g) * a, b + (255 - b) * a];
  };

export const burnFn =
  (exposure: number, range: ToneRange): PixelFn =>
  (r, g, b, k) => {
    const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const a = exposure * rangeWeight(l, range) * k * 0.35;
    return [r * (1 - a), g * (1 - a), b * (1 - a)];
  };

export const spongeFn =
  (saturate: boolean): PixelFn =>
  (r, g, b, k) => {
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    const f = 1 + (saturate ? 1 : -1) * k * 0.25;
    return [l + (r - l) * f, l + (g - l) * f, l + (b - l) * f];
  };

/** Sfocatura locale: sfoca la regione della punta e la miscela con il peso del pennello. */
export function blurDab(target: HTMLCanvasElement, cx: number, cy: number, size: number, hardness: number, strength: number, selLocal: HTMLCanvasElement | null): void {
  const r = size / 2;
  const pad = Math.ceil(size / 4) + 2;
  const reg = dabRegion(target, cx, cy, r, pad);
  if (!reg) return;
  const ctx = ctx2d(target);
  const img = ctx.getImageData(reg.x0, reg.y0, reg.w, reg.h);
  const blurred = gaussianBlurImageData(img, Math.max(1.5, size / 10));
  const sw = selectionWeights(selLocal, reg);
  const d = img.data;
  const b = blurred.data;
  for (let y = 0; y < reg.h; y++) {
    for (let x = 0; x < reg.w; x++) {
      const t = Math.hypot(reg.x0 + x + 0.5 - cx, reg.y0 + y + 0.5 - cy) / r;
      let k = tipFalloff(t, hardness) * strength * 0.6;
      if (sw) k *= sw[y * reg.w + x];
      if (k <= 0) continue;
      const i = (y * reg.w + x) * 4;
      for (let c = 0; c < 4; c++) d[i + c] = d[i + c] + (b[i + c] - d[i + c]) * k;
    }
  }
  ctx.putImageData(img, reg.x0, reg.y0);
}

/**
 * Fusione "correttiva" (healing): la texture della sorgente viene adattata
 * a colore/luminosità della destinazione risolvendo un'equazione di Laplace
 * (membrana) sulla differenza destinazione - sorgente, vincolata sul bordo.
 * @param base    pixel della destinazione prima del ritocco (coordinate locali)
 * @param source  canvas sorgente; pixel destinazione (x,y) = sorgente (x+off.x, y+off.y)
 * @param mask    pesi 0..255 della zona da correggere (stesse dimensioni di base)
 */
export function healBlend(
  target: HTMLCanvasElement,
  base: HTMLCanvasElement,
  source: HTMLCanvasElement,
  offset: { x: number; y: number },
  mask: Uint8Array,
  opacity: number,
): void {
  const W = base.width;
  const H = base.height;
  let x0 = W;
  let y0 = H;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (mask[y * W + x] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return;
  x0 = Math.max(0, x0 - 2);
  y0 = Math.max(0, y0 - 2);
  x1 = Math.min(W - 1, x1 + 2);
  y1 = Math.min(H - 1, y1 + 2);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const D = ctx2d(base).getImageData(x0, y0, w, h).data;
  const srcC = createCanvas(w, h);
  ctx2d(srcC).drawImage(source, -(x0 + offset.x), -(y0 + offset.y));
  const S = ctx2d(srcC).getImageData(0, 0, w, h).data;
  const n = w * h;
  const inside = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) inside[y * w + x] = mask[(y + y0) * W + x + x0] > 8 ? 1 : 0;
  // differenza (membrana): fissata sul bordo, interpolata all'interno
  const diff = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) diff[c][i] = D[i * 4 + c] - S[i * 4 + c];
  // inizializzazione: media della differenza sul bordo
  const avg = [0, 0, 0];
  let cnt = 0;
  for (let i = 0; i < n; i++)
    if (!inside[i]) {
      for (let c = 0; c < 3; c++) avg[c] += diff[c][i];
      cnt++;
    }
  for (let c = 0; c < 3; c++) avg[c] /= Math.max(1, cnt);
  for (let i = 0; i < n; i++) if (inside[i]) for (let c = 0; c < 3; c++) diff[c][i] = avg[c];
  const iters = Math.min(400, Math.max(60, Math.round(Math.max(w, h) * 1.5)));
  for (let it = 0; it < iters; it++) {
    for (let c = 0; c < 3; c++) {
      const f = diff[c];
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!inside[i]) continue;
          f[i] = (f[i - 1] + f[i + 1] + f[i - w] + f[i + w]) * 0.25;
        }
    }
  }
  const ctx = ctx2d(target);
  const outImg = ctx.getImageData(x0, y0, w, h);
  const O = outImg.data;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const m = (mask[(y + y0) * W + x + x0] / 255) * opacity;
      if (m <= 0) continue;
      for (let c = 0; c < 3; c++) {
        const healed = S[i * 4 + c] + diff[c][i];
        O[i * 4 + c] = D[i * 4 + c] + (healed - D[i * 4 + c]) * m;
      }
      O[i * 4 + 3] = D[i * 4 + 3] + (Math.max(D[i * 4 + 3], S[i * 4 + 3]) - D[i * 4 + 3]) * m;
    }
  ctx.putImageData(outImg, x0, y0);
}
