import type { FrameData, Layer, ShapeData, SmartObjectData, TextData } from '../types/document';
import { createCanvas, ctx2d } from './canvasUtils';

/** Rendering vettoriale/non distruttivo dei livelli testo, forma, smart object e cornice. */

export function textFont(t: TextData): string {
  return `${t.fontWeight} ${t.fontSize}px ${t.fontFamily}`;
}

export function renderTextCanvas(t: TextData): HTMLCanvasElement {
  const probe = ctx2d(createCanvas(1, 1));
  probe.font = textFont(t);
  const lines = (t.text.length ? t.text : ' ').split('\n');
  const pad = Math.ceil(t.fontSize * 0.2);
  const lineH = t.fontSize * t.lineHeight;
  const widths = lines.map((l) => probe.measureText(l || ' ').width);
  const w = Math.ceil(Math.max(...widths, t.fontSize * 0.5)) + pad * 2;
  const h = Math.ceil(lines.length * lineH + pad * 2 + t.fontSize * 0.15);
  const c = createCanvas(w, h);
  const ctx = ctx2d(c);
  ctx.font = textFont(t);
  ctx.fillStyle = t.color;
  ctx.textBaseline = 'top';
  ctx.textAlign = t.align;
  const x = t.align === 'left' ? pad : t.align === 'center' ? w / 2 : w - pad;
  lines.forEach((line, i) => {
    ctx.fillText(line, x, pad + i * lineH + (lineH - t.fontSize) / 2);
  });
  return c;
}

export function shapePadding(s: ShapeData): number {
  const head = s.kind === 'arrow' ? Math.max(12, s.strokeWidth * 4) : 0;
  return Math.ceil((s.stroke || s.kind === 'line' || s.kind === 'arrow' ? s.strokeWidth / 2 : 0) + head / 2 + 1);
}

export function renderShapeCanvas(s: ShapeData): HTMLCanvasElement {
  const pad = shapePadding(s);
  const c = createCanvas(Math.max(1, s.w) + pad * 2, Math.max(1, s.h) + pad * 2);
  const ctx = ctx2d(c);
  ctx.translate(pad, pad);
  ctx.lineWidth = s.strokeWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const strokeCol = s.stroke ?? s.fill ?? '#000000';
  if (s.kind === 'line' || s.kind === 'arrow') {
    const x0 = s.flipX ? s.w : 0;
    const y0 = s.flipY ? s.h : 0;
    const x1 = s.flipX ? 0 : s.w;
    const y1 = s.flipY ? 0 : s.h;
    const head = s.kind === 'arrow' ? Math.max(12, s.strokeWidth * 4) : 0;
    const ang = Math.atan2(y1 - y0, x1 - x0);
    const len = Math.hypot(x1 - x0, y1 - y0);
    const ex = s.kind === 'arrow' && len > head ? x1 - Math.cos(ang) * head * 0.8 : x1;
    const ey = s.kind === 'arrow' && len > head ? y1 - Math.sin(ang) * head * 0.8 : y1;
    ctx.strokeStyle = strokeCol;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    if (s.kind === 'arrow') {
      ctx.fillStyle = strokeCol;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - Math.cos(ang - 0.45) * head, y1 - Math.sin(ang - 0.45) * head);
      ctx.lineTo(x1 - Math.cos(ang + 0.45) * head, y1 - Math.sin(ang + 0.45) * head);
      ctx.closePath();
      ctx.fill();
    }
    return c;
  }
  ctx.beginPath();
  if (s.kind === 'ellipse') {
    ctx.ellipse(s.w / 2, s.h / 2, Math.max(0.5, s.w / 2), Math.max(0.5, s.h / 2), 0, 0, Math.PI * 2);
  } else if (s.kind === 'rounded') {
    ctx.roundRect(0, 0, s.w, s.h, Math.min(s.radius, s.w / 2, s.h / 2));
  } else {
    ctx.rect(0, 0, s.w, s.h);
  }
  if (s.fill) {
    ctx.fillStyle = s.fill;
    ctx.fill();
  }
  if (s.stroke && s.strokeWidth > 0) {
    ctx.strokeStyle = s.stroke;
    ctx.stroke();
  }
  return c;
}

export function renderSmartCanvas(s: SmartObjectData): HTMLCanvasElement {
  const c = createCanvas(s.w, s.h);
  const ctx = ctx2d(c);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // ricampionamento progressivo per riduzioni forti (qualità migliore)
  let src: HTMLCanvasElement = s.source;
  while (src.width / 2 > c.width && src.height / 2 > c.height) {
    const half = createCanvas(src.width / 2, src.height / 2);
    const hc = ctx2d(half);
    hc.imageSmoothingQuality = 'high';
    hc.drawImage(src, 0, 0, half.width, half.height);
    src = half;
  }
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export function renderFrameCanvas(f: FrameData): HTMLCanvasElement {
  const c = createCanvas(f.w, f.h);
  const ctx = ctx2d(c);
  ctx.save();
  ctx.beginPath();
  if (f.shape === 'ellipse') ctx.ellipse(f.w / 2, f.h / 2, f.w / 2, f.h / 2, 0, 0, Math.PI * 2);
  else ctx.rect(0, 0, f.w, f.h);
  ctx.clip();
  if (f.content) {
    const cw = f.content.width;
    const ch = f.content.height;
    const cover = Math.max(f.w / cw, f.h / ch) * f.contentScale;
    const dw = cw * cover;
    const dh = ch * cover;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(f.content, (f.w - dw) / 2 + f.contentOffsetX, (f.h - dh) / 2 + f.contentOffsetY, dw, dh);
  } else {
    ctx.fillStyle = 'rgba(160,160,160,0.25)';
    ctx.fillRect(0, 0, f.w, f.h);
    ctx.strokeStyle = 'rgba(200,200,200,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(f.w, f.h);
    ctx.moveTo(f.w, 0);
    ctx.lineTo(0, f.h);
    ctx.stroke();
  }
  ctx.restore();
  return c;
}

/** Rigenera il canvas di un livello non raster dai suoi dati vettoriali/sorgente. */
export function renderLayerContent(layer: Layer): HTMLCanvasElement {
  switch (layer.type) {
    case 'text':
      return layer.text ? renderTextCanvas(layer.text) : layer.canvas;
    case 'shape':
      return layer.shape ? renderShapeCanvas(layer.shape) : layer.canvas;
    case 'smart':
      return layer.smart ? renderSmartCanvas(layer.smart) : layer.canvas;
    case 'frame':
      return layer.frame ? renderFrameCanvas(layer.frame) : layer.canvas;
    default:
      return layer.canvas;
  }
}

/**
 * "Cuoce" un livello in raster: applica la rotazione nei pixel.
 * Restituisce canvas e nuova posizione (rotazione azzerata).
 * `source` (stesse dimensioni del canvas, es. la maschera) viene ruotato allo stesso modo.
 */
export function bakeRotation(layer: Layer, source: HTMLCanvasElement = layer.canvas): { canvas: HTMLCanvasElement; x: number; y: number } {
  if (!layer.rotation) return { canvas: source, x: layer.x, y: layer.y };
  const w = layer.canvas.width;
  const h = layer.canvas.height;
  const cos = Math.abs(Math.cos(layer.rotation));
  const sin = Math.abs(Math.sin(layer.rotation));
  // tolleranza sull'errore in virgola mobile (es. sin π ≈ 1e-16) per non allargare di 1 px
  const bw = Math.ceil(w * cos + h * sin - 1e-6);
  const bh = Math.ceil(w * sin + h * cos - 1e-6);
  const c = createCanvas(bw, bh);
  const ctx = ctx2d(c);
  ctx.translate(bw / 2, bh / 2);
  ctx.rotate(layer.rotation);
  ctx.drawImage(source, -w / 2, -h / 2);
  const cx = layer.x + w / 2;
  const cy = layer.y + h / 2;
  return { canvas: c, x: Math.round(cx - bw / 2), y: Math.round(cy - bh / 2) };
}
