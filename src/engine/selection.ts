import type { EditorDocument, Layer, Selection } from '../types/document';
import type { SelectionMode } from '../types/tools';
import { createCanvas, ctx2d } from './canvasUtils';
import { blurMask } from './filters';

/** Motore selezioni: maschere alpha in coordinate mondo + bordi per le "marching ants". */

export function worldBounds(doc: EditorDocument): { x: number; y: number; w: number; h: number } {
  if (!doc.artboards.length) return { x: 0, y: 0, w: doc.width, h: doc.height };
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const a of doc.artboards) {
    x0 = Math.min(x0, a.x);
    y0 = Math.min(y0, a.y);
    x1 = Math.max(x1, a.x + a.width);
    y1 = Math.max(y1, a.y + a.height);
  }
  return { x: Math.floor(x0), y: Math.floor(y0), w: Math.ceil(x1 - x0), h: Math.ceil(y1 - y0) };
}

export interface RawMask {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
}

/** Crea una maschera mondo disegnando con la funzione data (coordinate mondo). */
export function shapeMask(doc: EditorDocument, draw: (ctx: CanvasRenderingContext2D) => void, antiAlias = true): RawMask {
  const b = worldBounds(doc);
  const c = createCanvas(b.w, b.h);
  const ctx = ctx2d(c);
  ctx.translate(-b.x, -b.y);
  ctx.fillStyle = '#fff';
  draw(ctx);
  if (!antiAlias) hardenMask(c);
  return { canvas: c, x: b.x, y: b.y };
}

function hardenMask(c: HTMLCanvasElement): void {
  const ctx = ctx2d(c);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] >= 128 ? 255 : 0;
  ctx.putImageData(img, 0, 0);
}

/** Calcola bordi (Path2D) e bounding box; null se la maschera è vuota. */
export function buildSelection(canvas: HTMLCanvasElement, ox: number, oy: number): Selection | null {
  const w = canvas.width;
  const h = canvas.height;
  const d = ctx2d(canvas).getImageData(0, 0, w, h).data;
  // inside: pixel selezionati almeno al 50% (bordi visibili); limiti: qualunque pixel selezionato
  const inside = new Uint8Array(w * h);
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let visible = false;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = d[(y * w + x) * 4 + 3];
      if (a === 0) continue;
      if (a >= 128) {
        inside[y * w + x] = 1;
        visible = true;
      }
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : inside[y * w + x]);
  const path = new Path2D();
  // bordi orizzontali
  for (let y = minY; y <= maxY + 1; y++) {
    let run = -1;
    for (let x = minX; x <= maxX + 1; x++) {
      const edge = x <= maxX && at(x, y) !== at(x, y - 1);
      if (edge && run < 0) run = x;
      if (!edge && run >= 0) {
        path.moveTo(ox + run, oy + y);
        path.lineTo(ox + x, oy + y);
        run = -1;
      }
    }
  }
  // bordi verticali
  for (let x = minX; x <= maxX + 1; x++) {
    let run = -1;
    for (let y = minY; y <= maxY + 1; y++) {
      const edge = y <= maxY && at(x, y) !== at(x - 1, y);
      if (edge && run < 0) run = y;
      if (!edge && run >= 0) {
        path.moveTo(ox + x, oy + run);
        path.lineTo(ox + x, oy + y);
        run = -1;
      }
    }
  }
  return {
    canvas,
    x: ox,
    y: oy,
    bounds: { x: ox + minX, y: oy + minY, w: maxX - minX + 1, h: maxY - minY + 1 },
    edges: path,
    faint: !visible,
  };
}

/** Combina una nuova maschera con la selezione esistente secondo la modalità. */
export function combineSelection(doc: EditorDocument, existing: Selection | null, mask: RawMask, mode: SelectionMode): Selection | null {
  if (mode === 'new' || !existing) {
    if (mode === 'subtract' || mode === 'intersect') return existing ? buildSelection(existing.canvas, existing.x, existing.y) : null;
    return buildSelection(mask.canvas, mask.x, mask.y);
  }
  const b = worldBounds(doc);
  const c = createCanvas(b.w, b.h);
  const ctx = ctx2d(c);
  ctx.drawImage(existing.canvas, existing.x - b.x, existing.y - b.y);
  ctx.globalCompositeOperation = mode === 'add' ? 'source-over' : mode === 'subtract' ? 'destination-out' : 'destination-in';
  ctx.drawImage(mask.canvas, mask.x - b.x, mask.y - b.y);
  return buildSelection(c, b.x, b.y);
}

export function selectAll(doc: EditorDocument): Selection | null {
  const m = shapeMask(doc, (ctx) => {
    const b = worldBounds(doc);
    ctx.fillRect(b.x, b.y, b.w, b.h);
  });
  return buildSelection(m.canvas, m.x, m.y);
}

export function invertSelection(doc: EditorDocument, sel: Selection | null): Selection | null {
  if (!sel) return selectAll(doc);
  const b = worldBounds(doc);
  const c = createCanvas(b.w, b.h);
  const ctx = ctx2d(c);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, b.w, b.h);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(sel.canvas, sel.x - b.x, sel.y - b.y);
  return buildSelection(c, b.x, b.y);
}

export function featherSelection(sel: Selection, radius: number): Selection | null {
  if (radius <= 0) return sel;
  const w = sel.canvas.width;
  const h = sel.canvas.height;
  const ctx = ctx2d(sel.canvas);
  const d = ctx.getImageData(0, 0, w, h).data;
  const m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3];
  const blurred = blurMask(m, w, h, radius);
  const c = createCanvas(w, h);
  const cctx = ctx2d(c);
  const img = cctx.createImageData(w, h);
  for (let i = 0; i < blurred.length; i++) {
    img.data[i * 4] = 255;
    img.data[i * 4 + 1] = 255;
    img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = blurred[i];
  }
  cctx.putImageData(img, 0, 0);
  return buildSelection(c, sel.x, sel.y);
}

/** Trasla la selezione (crea nuovo oggetto, la selezione è immutabile). */
export function translateSelection(sel: Selection, dx: number, dy: number): Selection | null {
  return buildSelection(sel.canvas, sel.x + Math.round(dx), sel.y + Math.round(dy));
}

/** Maschera della selezione nel sistema locale di un livello (stesse dimensioni del canvas del livello). */
export function selectionForLayer(sel: Selection, layer: Layer): HTMLCanvasElement {
  const c = createCanvas(layer.canvas.width, layer.canvas.height);
  ctx2d(c).drawImage(sel.canvas, sel.x - layer.x, sel.y - layer.y);
  return c;
}

/** Ritaglia (destination-in) un canvas locale al livello con la selezione. */
export function clipToSelection(target: HTMLCanvasElement, sel: Selection | null, layer: Layer): void {
  if (!sel) return;
  const ctx = ctx2d(target);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(sel.canvas, sel.x - layer.x, sel.y - layer.y);
  ctx.restore();
}

export function selectionAlphaAt(sel: Selection, wx: number, wy: number): number {
  const x = Math.floor(wx - sel.x);
  const y = Math.floor(wy - sel.y);
  if (x < 0 || y < 0 || x >= sel.canvas.width || y >= sel.canvas.height) return 0;
  return ctx2d(sel.canvas).getImageData(x, y, 1, 1).data[3];
}

/** Maschera 0..255 della selezione nelle coordinate locali di un livello. */
export function selectionMaskArray(sel: Selection, layer: Layer): Uint8Array {
  const c = selectionForLayer(sel, layer);
  const d = ctx2d(c).getImageData(0, 0, c.width, c.height).data;
  const m = new Uint8Array(c.width * c.height);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3];
  return m;
}

/** Crea una selezione da un poligono (coordinate mondo). */
export function polygonMask(doc: EditorDocument, pts: { x: number; y: number }[], antiAlias = true): RawMask {
  return shapeMask(
    doc,
    (ctx) => {
      if (pts.length < 3) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fill();
    },
    antiAlias,
  );
}
