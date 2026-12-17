import type { Layer, Selection } from '../types/document';
import type { Point } from '../types/tools';
import { cloneCanvas, createCanvas, ctx2d } from './canvasUtils';
import { clipToSelection } from './selection';

/** Motore pennelli: punte con durezza, interpolazione Bézier dei tratti e sessioni di tratto con buffer. */

const tipCache = new Map<string, HTMLCanvasElement>();

/** Punta circolare bianca (alpha = caduta) per dimensione e durezza. */
export function getTip(size: number, hardness: number, color = '#ffffff'): HTMLCanvasElement {
  const d = Math.max(1, Math.round(size));
  const key = `${d}|${hardness.toFixed(2)}|${color}`;
  const hit = tipCache.get(key);
  if (hit) return hit;
  const c = createCanvas(d + 2, d + 2);
  const ctx = ctx2d(c);
  const r = d / 2;
  const cx = c.width / 2;
  if (d <= 2) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cx, Math.max(0.5, r), 0, Math.PI * 2);
    ctx.fill();
  } else {
    const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, r);
    const h = Math.min(0.99, Math.max(0, hardness));
    g.addColorStop(0, color);
    g.addColorStop(h, color);
    g.addColorStop(1, hexAlpha(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cx, r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (tipCache.size > 64) tipCache.delete(tipCache.keys().next().value as string);
  tipCache.set(key, c);
  return c;
}

function hexAlpha(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Caduta numerica (0..1) a distanza normalizzata t (0 = centro, 1 = bordo). */
export function tipFalloff(t: number, hardness: number): number {
  if (t >= 1) return 0;
  if (t <= hardness) return 1;
  const k = (t - hardness) / Math.max(0.0001, 1 - hardness);
  return 1 - k * k * (3 - 2 * k);
}

/** Interpolatore di tratto: stabilizzazione + curve quadratiche tra punti medi + spaziatura costante. */
export class StrokePath {
  private pts: Point[] = [];
  private lastSample: Point | null = null;
  private acc = 0;

  constructor(
    private spacing: number,
    private smoothing: number,
  ) {}

  private walk(samples: Point[], out: Point[]): void {
    for (const q of samples) {
      if (!this.lastSample) {
        this.lastSample = q;
        out.push(q);
        continue;
      }
      let from = this.lastSample;
      let d = Math.hypot(q.x - from.x, q.y - from.y);
      while (this.acc + d >= this.spacing) {
        const need = this.spacing - this.acc;
        const t = d === 0 ? 0 : need / d;
        const p = { x: from.x + (q.x - from.x) * t, y: from.y + (q.y - from.y) * t };
        out.push(p);
        from = p;
        d -= need;
        this.acc = 0;
      }
      this.acc += d;
      this.lastSample = q;
    }
  }

  add(raw: Point): Point[] {
    const prev = this.pts[this.pts.length - 1];
    const k = 1 - Math.min(0.9, this.smoothing * 0.9);
    const p = prev ? { x: prev.x + (raw.x - prev.x) * k, y: prev.y + (raw.y - prev.y) * k } : raw;
    this.pts.push(p);
    const out: Point[] = [];
    const n = this.pts.length;
    if (n === 1) {
      this.walk([p], out);
      return out;
    }
    const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    if (n === 2) {
      this.walk(this.line(this.pts[0], mid(this.pts[0], this.pts[1])), out);
      return out;
    }
    const a = mid(this.pts[n - 3], this.pts[n - 2]);
    const c = this.pts[n - 2];
    const b = mid(this.pts[n - 2], this.pts[n - 1]);
    const len = Math.hypot(c.x - a.x, c.y - a.y) + Math.hypot(b.x - c.x, b.y - c.y);
    const steps = Math.max(2, Math.ceil(len / Math.max(0.5, this.spacing / 2)));
    const samples: Point[] = [];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      samples.push({ x: mt * mt * a.x + 2 * mt * t * c.x + t * t * b.x, y: mt * mt * a.y + 2 * mt * t * c.y + t * t * b.y });
    }
    this.walk(samples, out);
    return out;
  }

  end(): Point[] {
    const n = this.pts.length;
    if (n < 2) return [];
    const out: Point[] = [];
    const last = this.pts[n - 1];
    const prev = this.pts[n - 2];
    this.walk(this.line({ x: (prev.x + last.x) / 2, y: (prev.y + last.y) / 2 }, last), out);
    return out;
  }

  private line(a: Point, b: Point): Point[] {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(len / Math.max(0.5, this.spacing / 2)));
    const out: Point[] = [];
    for (let i = 1; i <= steps; i++) out.push({ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps });
    return out;
  }
}

export type StrokeMode = 'paint' | 'erase' | 'replace' | 'clone';

export interface StrokeConfig {
  layer: Layer;
  target: HTMLCanvasElement; // canvas del livello o della maschera
  mode: StrokeMode;
  opacity: number;
  selection: Selection | null;
  /** per replace/clone: sorgente in coordinate locali del target, con offset */
  source?: HTMLCanvasElement;
  sourceOffset?: Point;
  /** usa la copia iniziale del target come sorgente (timbro clone senza effetto eco) */
  useBaseAsSource?: boolean;
}

/**
 * Sessione di tratto: i dab si accumulano in un buffer separato; il target viene
 * ricomposto da (copia iniziale + buffer * opacità), come l'opacità del tratto in Photoshop.
 */
export class StrokeSession {
  readonly base: HTMLCanvasElement;
  readonly buffer: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;

  constructor(private cfg: StrokeConfig) {
    this.base = cloneCanvas(cfg.target);
    this.buffer = createCanvas(cfg.target.width, cfg.target.height);
    this.bctx = ctx2d(this.buffer);
  }

  /** Disegna un dab (in coordinate locali del target). */
  dab(x: number, y: number, size: number, hardness: number, color: string, flow: number): void {
    const tip = getTip(size, hardness, this.cfg.mode === 'paint' ? color : '#ffffff');
    this.bctx.globalAlpha = flow;
    this.bctx.drawImage(tip, x - tip.width / 2, y - tip.height / 2);
  }

  /** Ricompone il target. */
  composite(): void {
    const { target, mode, opacity, selection, layer } = this.cfg;
    const ctx = ctx2d(target);
    const buf = cloneCanvas(this.buffer);
    if (selection) clipToSelection(buf, selection, layer);
    ctx.save();
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(this.base, 0, 0);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = opacity;
    if (mode === 'paint') {
      ctx.drawImage(buf, 0, 0);
    } else if (mode === 'erase') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(buf, 0, 0);
    } else if (this.cfg.source || this.cfg.useBaseAsSource) {
      const off = this.cfg.sourceOffset ?? { x: 0, y: 0 };
      const src = createCanvas(target.width, target.height);
      const sctx = ctx2d(src);
      sctx.drawImage(this.cfg.useBaseAsSource ? this.base : (this.cfg.source as HTMLCanvasElement), off.x, off.y);
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(buf, 0, 0);
      if (mode === 'replace') {
        // interpolazione esatta: base*(1-m) + sorgente*m
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(buf, 0, 0);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(src, 0, 0);
      } else {
        ctx.drawImage(src, 0, 0);
      }
    }
    ctx.restore();
  }
}

/** Colore medio in un'area circolare (per Pennello miscela). */
export function sampleAverage(c: HTMLCanvasElement, x: number, y: number, r: number): [number, number, number, number] {
  const rr = Math.max(1, Math.round(r));
  const x0 = Math.max(0, Math.round(x - rr));
  const y0 = Math.max(0, Math.round(y - rr));
  const w = Math.min(c.width - x0, rr * 2);
  const h = Math.min(c.height - y0, rr * 2);
  if (w <= 0 || h <= 0) return [0, 0, 0, 0];
  const d = ctx2d(c).getImageData(x0, y0, w, h).data;
  let R = 0;
  let G = 0;
  let B = 0;
  let A = 0;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    R += d[i] * a;
    G += d[i + 1] * a;
    B += d[i + 2] * a;
    A += a;
  }
  if (A === 0) return [0, 0, 0, 0];
  return [R / A, G / A, B / A, A / (d.length / 4)];
}
