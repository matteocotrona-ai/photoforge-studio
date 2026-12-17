import { createCanvas, ctx2d } from './canvasUtils';

export interface FloodOptions {
  tolerance: number; // 0..255
  contiguous: boolean;
  /** limita la ricerca a un rettangolo (coordinate immagine) */
  limit?: { x: number; y: number; w: number; h: number };
  /** colore di riferimento esplicito; se assente si usa il pixel seme */
  refColor?: [number, number, number, number];
}

function colorMatch(d: Uint8ClampedArray, i: number, r: number, g: number, b: number, a: number, tol: number): boolean {
  // distanza stile Photoshop: massimo scarto per canale, alpha incluso
  if (a === 0 && d[i + 3] === 0) return true;
  return (
    Math.abs(d[i] - r) <= tol &&
    Math.abs(d[i + 1] - g) <= tol &&
    Math.abs(d[i + 2] - b) <= tol &&
    Math.abs(d[i + 3] - a) <= tol
  );
}

/**
 * Flood fill a scanline con tolleranza. Restituisce una maschera 0/255 (w*h).
 * Usato da Secchiello, Bacchetta Magica, Gomma Magica e Selezione Rapida.
 */
export function floodFillMask(img: ImageData, sx: number, sy: number, opts: FloodOptions): Uint8Array {
  const { width: w, height: h, data } = img;
  const mask = new Uint8Array(w * h);
  sx = Math.floor(sx);
  sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return mask;
  const lim = opts.limit
    ? {
        x0: Math.max(0, Math.floor(opts.limit.x)),
        y0: Math.max(0, Math.floor(opts.limit.y)),
        x1: Math.min(w - 1, Math.ceil(opts.limit.x + opts.limit.w)),
        y1: Math.min(h - 1, Math.ceil(opts.limit.y + opts.limit.h)),
      }
    : { x0: 0, y0: 0, x1: w - 1, y1: h - 1 };
  const si = (sy * w + sx) * 4;
  const [r, g, b, a] = opts.refColor ?? [data[si], data[si + 1], data[si + 2], data[si + 3]];
  const tol = opts.tolerance;

  if (!opts.contiguous) {
    for (let y = lim.y0; y <= lim.y1; y++) {
      for (let x = lim.x0; x <= lim.x1; x++) {
        const p = y * w + x;
        if (colorMatch(data, p * 4, r, g, b, a, tol)) mask[p] = 255;
      }
    }
    return mask;
  }

  const visited = new Uint8Array(w * h);
  const stack: number[] = [sx, sy];
  while (stack.length) {
    const y = stack.pop() as number;
    let x = stack.pop() as number;
    let p = y * w + x;
    while (x >= lim.x0 && !visited[p] && colorMatch(data, p * 4, r, g, b, a, tol)) {
      x--;
      p--;
    }
    x++;
    p++;
    let spanUp = false;
    let spanDown = false;
    while (x <= lim.x1 && !visited[p] && colorMatch(data, p * 4, r, g, b, a, tol)) {
      visited[p] = 1;
      mask[p] = 255;
      if (y > lim.y0) {
        const up = p - w;
        const ok = !visited[up] && colorMatch(data, up * 4, r, g, b, a, tol);
        if (!spanUp && ok) {
          stack.push(x, y - 1);
          spanUp = true;
        } else if (spanUp && !ok) spanUp = false;
      }
      if (y < lim.y1) {
        const dn = p + w;
        const ok = !visited[dn] && colorMatch(data, dn * 4, r, g, b, a, tol);
        if (!spanDown && ok) {
          stack.push(x, y + 1);
          spanDown = true;
        } else if (spanDown && !ok) spanDown = false;
      }
      x++;
      p++;
    }
  }
  return mask;
}

/** Converte una maschera 0..255 in un canvas alpha (bianco). */
export function maskToCanvas(mask: Uint8Array, w: number, h: number): HTMLCanvasElement {
  const c = createCanvas(w, h);
  const ctx = ctx2d(c);
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let i = 0; i < mask.length; i++) {
    const o = i * 4;
    d[o] = 255;
    d[o + 1] = 255;
    d[o + 2] = 255;
    d[o + 3] = mask[i];
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Estrae l'alpha di un canvas come maschera. */
export function canvasToMask(c: HTMLCanvasElement): Uint8Array {
  const d = ctx2d(c).getImageData(0, 0, c.width, c.height).data;
  const m = new Uint8Array(c.width * c.height);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3];
  return m;
}
