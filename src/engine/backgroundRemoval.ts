import { blobToCanvas, canvasToBlob, createCanvas, ctx2d } from './canvasUtils';
import { blurMask } from './filters';

/**
 * Rimozione sfondo:
 *  - modalità AI: @imgly/background-removal (modello ONNX scaricato dalla rete), con timeout;
 *  - fallback locale: modello colore dello sfondo dai bordi (k-means in Lab), soglia di Otsu,
 *    regione connessa ai bordi, pulizia morfologica e raffinamento morbido dei bordi.
 * Restituisce una maschera alpha (0..255) delle stesse dimensioni dell'immagine.
 */

export interface BgResult {
  mask: Uint8Array;
  engine: 'ai' | 'local';
}

function toLab(r: number, g: number, b: number): [number, number, number] {
  const lin = (v: number) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const R = lin(r);
  const G = lin(g);
  const B = lin(b);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
  const y = f(R * 0.2126 + G * 0.7152 + B * 0.0722);
  const z = f((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function kmeans(samples: [number, number, number][], k: number): { centers: [number, number, number][]; spread: number[] } {
  const centers: [number, number, number][] = [];
  for (let i = 0; i < k; i++) centers.push([...samples[Math.floor(((i + 0.5) / k) * samples.length)]] as [number, number, number]);
  const assign = new Int32Array(samples.length);
  for (let it = 0; it < 12; it++) {
    for (let i = 0; i < samples.length; i++) {
      let best = 0;
      let bd = Infinity;
      for (let c = 0; c < k; c++) {
        const d = (samples[i][0] - centers[c][0]) ** 2 + (samples[i][1] - centers[c][1]) ** 2 + (samples[i][2] - centers[c][2]) ** 2;
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      assign[i] = best;
    }
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < samples.length; i++) {
      const s = sums[assign[i]];
      s[0] += samples[i][0];
      s[1] += samples[i][1];
      s[2] += samples[i][2];
      s[3]++;
    }
    sums.forEach((s, c) => {
      if (s[3]) centers[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
  }
  const spread = centers.map((c, ci) => {
    let acc = 0;
    let n = 0;
    for (let i = 0; i < samples.length; i++)
      if (assign[i] === ci) {
        acc += Math.sqrt((samples[i][0] - c[0]) ** 2 + (samples[i][1] - c[1]) ** 2 + (samples[i][2] - c[2]) ** 2);
        n++;
      }
    return n ? acc / n : 0;
  });
  return { centers, spread };
}

function otsu(values: Float32Array, max: number): number {
  const bins = 256;
  const hist = new Float64Array(bins);
  for (const v of values) hist[Math.min(bins - 1, Math.floor((v / max) * (bins - 1)))]++;
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < bins; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let thr = 0;
  for (let i = 0; i < bins; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      thr = i;
    }
  }
  return (thr / (bins - 1)) * max;
}

/** Segmentazione locale (nessuna rete necessaria). */
export function removeBackgroundLocal(img: ImageData): Uint8Array {
  const { width: w, height: h, data } = img;
  const n = w * h;
  const border = Math.max(2, Math.round(Math.min(w, h) * 0.02));
  const samples: [number, number, number][] = [];
  const step = Math.max(1, Math.round((2 * (w + h) * border) / 4000));
  let k = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (x >= border && x < w - border && y >= border && y < h - border) continue;
      if (k++ % step) continue;
      const i = (y * w + x) * 4;
      if (data[i + 3] < 16) continue;
      samples.push(toLab(data[i], data[i + 1], data[i + 2]));
    }
  const mask = new Uint8Array(n).fill(255);
  if (samples.length < 8) return mask;
  const { centers, spread } = kmeans(samples, Math.min(4, samples.length));
  const dist = new Float32Array(n);
  let maxD = 1;
  for (let i = 0; i < n; i++) {
    if (data[i * 4 + 3] < 16) {
      dist[i] = 0;
      continue;
    }
    const lab = toLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    let best = Infinity;
    for (let c = 0; c < centers.length; c++) {
      const d = Math.sqrt((lab[0] - centers[c][0]) ** 2 + (lab[1] - centers[c][1]) ** 2 + (lab[2] - centers[c][2]) ** 2) / (1 + spread[c] * 0.08);
      if (d < best) best = d;
    }
    dist[i] = best;
    if (best > maxD) maxD = best;
  }
  const thr = Math.max(10, Math.min(45, otsu(dist, maxD) * 0.85));
  // regione di sfondo connessa ai bordi
  const bg = new Uint8Array(n);
  const stack: number[] = [];
  const push = (i: number) => {
    if (!bg[i] && dist[i] < thr) {
      bg[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (stack.length) {
    const i = stack.pop() as number;
    const x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < n - w) push(i + w);
  }
  // rimozione isole di primo piano troppo piccole
  const seen = new Uint8Array(n);
  const island = new Uint8Array(n);
  const minArea = Math.max(24, n * 0.0015);
  for (let s = 0; s < n; s++) {
    if (bg[s] || seen[s]) continue;
    const comp: number[] = [s];
    seen[s] = 1;
    for (let q = 0; q < comp.length; q++) {
      const i = comp[q];
      const x = i % w;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < n - w ? i + w : -1];
      for (const j of nb) if (j >= 0 && !bg[j] && !seen[j]) {
        seen[j] = 1;
        comp.push(j);
      }
    }
    if (comp.length < minArea)
      for (const i of comp) {
        bg[i] = 1;
        island[i] = 1;
      }
  }
  // alpha morbido ai bordi: transizione basata sulla distanza colore
  for (let i = 0; i < n; i++) {
    if (!bg[i]) {
      mask[i] = 255;
      continue;
    }
    if (island[i]) {
      mask[i] = 0;
      continue;
    }
    const t = (dist[i] - thr * 0.55) / (thr * 0.45);
    mask[i] = t <= 0 ? 0 : t >= 1 ? 200 : Math.round(t * t * (3 - 2 * t) * 200);
  }
  // anti-alias finale del contorno
  return blurMask(mask, w, h, 1.2);
}

/** Tenta la rimozione con @imgly/background-removal (richiede rete per il modello). */
async function removeBackgroundAI(canvas: HTMLCanvasElement, onProgress?: (msg: string) => void, timeoutMs = 90000): Promise<Uint8Array> {
  if (!navigator.onLine) throw new Error('Rete non disponibile');
  const mod = await import('@imgly/background-removal');
  const blob = await canvasToBlob(canvas, 'image/png');
  const task = mod.removeBackground(blob, {
    output: { format: 'image/png' },
    progress: (key: string, current: number, total: number) => onProgress?.(`Modello AI: ${key} ${total ? Math.round((current / total) * 100) : 0}%`),
  });
  const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Timeout caricamento modello')), timeoutMs));
  const out = await Promise.race([task, timeout]);
  const res = await blobToCanvas(out);
  const scaled = createCanvas(canvas.width, canvas.height);
  ctx2d(scaled).drawImage(res, 0, 0, canvas.width, canvas.height);
  const d = ctx2d(scaled).getImageData(0, 0, canvas.width, canvas.height).data;
  const mask = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3];
  return mask;
}

export async function removeBackground(
  canvas: HTMLCanvasElement,
  useAI: boolean,
  onProgress?: (msg: string) => void,
): Promise<BgResult & { fallbackReason?: string }> {
  let fallbackReason: string | undefined;
  if (useAI) {
    try {
      const mask = await removeBackgroundAI(canvas, onProgress);
      return { mask, engine: 'ai' };
    } catch (e) {
      fallbackReason = e instanceof Error ? e.message : String(e);
    }
  }
  onProgress?.('Segmentazione locale…');
  await new Promise((r) => setTimeout(r, 0));
  const img = ctx2d(canvas).getImageData(0, 0, canvas.width, canvas.height);
  return { mask: removeBackgroundLocal(img), engine: 'local', fallbackReason };
}
