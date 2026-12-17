import { yieldToUI } from './canvasUtils';

/**
 * Content-Aware Fill locale:
 * 1) diffusione "a buccia di cipolla" dal bordo verso l'interno (inizializzazione),
 * 2) ricerca di patch (PatchMatch semplificato: propagazione + campionamento casuale)
 *    nell'area circostante, con due passate (avanti/indietro),
 * 3) ammorbidimento del bordo della zona ricostruita.
 */

export interface CafOptions {
  patchSize?: number; // dispari
  passes?: number;
  onProgress?: (p: number) => void;
  seed?: number;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export async function contentAwareFill(src: ImageData, hole: Uint8Array, opts: CafOptions = {}): Promise<ImageData> {
  const { width: w, height: h } = src;
  const out = new ImageData(new Uint8ClampedArray(src.data), w, h);
  const d = out.data;
  const P = opts.patchSize ?? 7;
  const half = P >> 1;
  const rand = rng(opts.seed ?? 1337);

  // bounding box del buco
  let bx0 = w;
  let by0 = h;
  let bx1 = -1;
  let by1 = -1;
  let holeCount = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (hole[y * w + x]) {
        holeCount++;
        if (x < bx0) bx0 = x;
        if (x > bx1) bx1 = x;
        if (y < by0) by0 = y;
        if (y > by1) by1 = y;
      }
  if (!holeCount) return out;

  // 1) diffusione a buccia di cipolla
  const filled = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) filled[i] = hole[i] ? 0 : 1;
  const order: number[] = [];
  let frontier: number[] = [];
  for (let y = by0; y <= by1; y++)
    for (let x = bx0; x <= bx1; x++) {
      const i = y * w + x;
      if (!hole[i]) continue;
      if (
        (x > 0 && filled[i - 1]) ||
        (x < w - 1 && filled[i + 1]) ||
        (y > 0 && filled[i - w]) ||
        (y < h - 1 && filled[i + w])
      )
        frontier.push(i);
    }
  const queued = new Uint8Array(w * h);
  for (const i of frontier) queued[i] = 1;
  while (frontier.length) {
    const next: number[] = [];
    const values: [number, number, number, number, number][] = [];
    for (const i of frontier) {
      const x = i % w;
      const y = (i / w) | 0;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (!filled[j]) continue;
          r += d[j * 4];
          g += d[j * 4 + 1];
          b += d[j * 4 + 2];
          a += d[j * 4 + 3];
          n++;
        }
      values.push([i, r / n, g / n, b / n, a / n]);
    }
    for (const [i, r, g, b, a] of values) {
      d[i * 4] = r;
      d[i * 4 + 1] = g;
      d[i * 4 + 2] = b;
      d[i * 4 + 3] = a;
      filled[i] = 1;
      order.push(i);
    }
    for (const i of frontier) {
      const x = i % w;
      const y = (i / w) | 0;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      for (const j of nb) if (j >= 0 && hole[j] && !queued[j]) {
        queued[j] = 1;
        next.push(j);
      }
    }
    frontier = next;
  }

  // 2) PatchMatch semplificato
  const margin = Math.max(48, Math.round(Math.max(bx1 - bx0, by1 - by0) * 1.5));
  const sx0 = Math.max(half, bx0 - margin);
  const sy0 = Math.max(half, by0 - margin);
  const sx1 = Math.min(w - 1 - half, bx1 + margin);
  const sy1 = Math.min(h - 1 - half, by1 + margin);
  // immagine integrale del buco per verificare patch sorgente completamente note
  const iw = w + 1;
  const integ = new Uint32Array(iw * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += hole[y * w + x] || src.data[(y * w + x) * 4 + 3] < 8 ? 1 : 0;
      integ[(y + 1) * iw + x + 1] = integ[y * iw + x + 1] + row;
    }
  }
  const validCenters: number[] = [];
  const valid = new Uint8Array(w * h);
  for (let y = sy0; y <= sy1; y++)
    for (let x = sx0; x <= sx1; x++) {
      const x0 = x - half;
      const y0 = y - half;
      const x1 = x + half + 1;
      const y1 = y + half + 1;
      const sum = integ[y1 * iw + x1] - integ[y0 * iw + x1] - integ[y1 * iw + x0] + integ[y0 * iw + x0];
      if (sum === 0) {
        validCenters.push(y * w + x);
        valid[y * w + x] = 1;
      }
    }
  if (!validCenters.length) {
    opts.onProgress?.(1);
    return out;
  }

  const patchArea = P * P;
  const candidates = Math.max(6, Math.min(60, Math.floor(4e7 / (holeCount * patchArea))));
  const nnf = new Int32Array(w * h).fill(-1);
  const passes = opts.passes ?? 2;

  const patchDist = (ci: number, si: number, limit: number): number => {
    const cx = ci % w;
    const cy = (ci / w) | 0;
    const sxp = si % w;
    const syp = (si / w) | 0;
    let sum = 0;
    for (let dy = -half; dy <= half; dy++) {
      const ty = cy + dy;
      if (ty < 0 || ty >= h) continue;
      for (let dx = -half; dx <= half; dx++) {
        const tx = cx + dx;
        if (tx < 0 || tx >= w) continue;
        const t = ty * w + tx;
        const s = (syp + dy) * w + (sxp + dx);
        const wgt = hole[t] ? 1 : 2;
        const dr = d[t * 4] - d[s * 4];
        const dg = d[t * 4 + 1] - d[s * 4 + 1];
        const db = d[t * 4 + 2] - d[s * 4 + 2];
        sum += (dr * dr + dg * dg + db * db) * wgt;
        if (sum > limit) return sum;
      }
    }
    return sum;
  };

  const total = order.length * passes;
  let done = 0;
  for (let pass = 0; pass < passes; pass++) {
    const seq = pass % 2 === 0 ? order : [...order].reverse();
    const step = pass % 2 === 0 ? 1 : -1;
    for (let k = 0; k < seq.length; k++) {
      const i = seq[k];
      let best = nnf[i];
      let bestD = best >= 0 ? patchDist(i, best, Infinity) : Infinity;
      const tryC = (c: number) => {
        // solo patch sorgente interamente note (né buco né trasparenza)
        if (c < 0 || c >= w * h || !valid[c]) return;
        const dd = patchDist(i, c, bestD);
        if (dd < bestD) {
          bestD = dd;
          best = c;
        }
      };
      // propagazione dai vicini già elaborati (offset coerente)
      const left = i - step;
      const up = i - step * w;
      if (left >= 0 && left < w * h && nnf[left] >= 0) tryC(nnf[left] + step);
      if (up >= 0 && up < w * h && nnf[up] >= 0) tryC(nnf[up] + step * w);
      // campionamento casuale: metà locale attorno al migliore, metà globale
      for (let c = 0; c < candidates; c++) {
        if (best >= 0 && c % 2 === 0) {
          const radius = Math.max(2, margin >> (c >> 1));
          const bxp = (best % w) + Math.round((rand() * 2 - 1) * radius);
          const byp = ((best / w) | 0) + Math.round((rand() * 2 - 1) * radius);
          const cand = byp * w + bxp;
          if (bxp >= sx0 && bxp <= sx1 && byp >= sy0 && byp <= sy1) tryC(cand);
        } else {
          tryC(validCenters[(rand() * validCenters.length) | 0]);
        }
      }
      if (best >= 0) {
        nnf[i] = best;
        d[i * 4] = d[best * 4];
        d[i * 4 + 1] = d[best * 4 + 1];
        d[i * 4 + 2] = d[best * 4 + 2];
        d[i * 4 + 3] = d[best * 4 + 3];
      }
      done++;
      if (done % 1500 === 0) {
        opts.onProgress?.(done / total);
        await yieldToUI();
      }
    }
  }

  // 3) ammorbidimento dei pixel ricostruiti a contatto con il bordo
  const copy = new Uint8ClampedArray(d);
  for (const i of order) {
    const x = i % w;
    const y = (i / w) | 0;
    let nearEdge = false;
    for (let dy = -2; dy <= 2 && !nearEdge; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && !hole[ny * w + nx]) {
          nearEdge = true;
          break;
        }
      }
    if (!nearEdge) continue;
    for (let c = 0; c < 4; c++) {
      let acc = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          acc += copy[(ny * w + nx) * 4 + c];
          n++;
        }
      d[i * 4 + c] = acc / n;
    }
  }
  opts.onProgress?.(1);
  return out;
}
