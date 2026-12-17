import type { Layer } from '../types/document';
import type { ToolId } from '../types/tools';
import { StrokePath, StrokeSession, getTip, sampleAverage } from '../engine/brushEngine';
import { ctx2d, hexToRgb, rgbToHex } from '../engine/canvasUtils';
import { floodFillMask } from '../engine/floodFill';
import { selectionMaskArray } from '../engine/selection';
import { snapshotLayerCanvas } from '../state/historyManager';
import { guardPaintable, guardPixels } from '../state/layerActions';
import { editsMask } from '../state/maskActions';
import { getState } from '../state/useEditorStore';
import { overlay } from './toolState';
import { finishEdit, liveUpdate, maskPaintColor, paintTarget, toLocal, type ToolHandler, type ToolPointer } from './toolUtils';

/** Pennello (B), Matita (N), Pennello miscela, Pennello storia, Gomma (E), Gomma magica. */

let layer: Layer | null = null;
let session: StrokeSession | null = null;
let path: StrokePath | null = null;
let lastPt: { x: number; y: number } | null = null;

function startSession(p: ToolPointer, mode: 'paint' | 'erase' | 'replace'): boolean {
  // il Pennello storia ripristina pixel: non ha senso sulla maschera
  layer = mode === 'replace' ? guardPixels() : guardPaintable();
  if (!layer) return false;
  const s = getState();
  const st = s.settings;
  let effMode = mode;
  const target = paintTarget(layer);
  if (editsMask(layer) && mode === 'paint') {
    effMode = maskPaintColor(s.fg).erase ? 'erase' : 'paint';
  }
  if (editsMask(layer) && mode === 'erase') effMode = 'paint';
  let source: HTMLCanvasElement | undefined;
  let sourceOffset: { x: number; y: number } | undefined;
  if (mode === 'replace') {
    const entry = s.history[s.historyBrushSource];
    const snap = entry ? snapshotLayerCanvas(entry, layer.id) : null;
    if (!snap) {
      s.toast('warning', 'Il livello non esiste nello stato di cronologia scelto come sorgente del Pennello storia.');
      layer = null;
      return false;
    }
    source = snap.canvas;
    sourceOffset = { x: snap.x - layer.x, y: snap.y - layer.y };
  }
  session = new StrokeSession({
    layer,
    target,
    mode: effMode,
    opacity: st.opacity * (editsMask(layer) ? maskPaintColor(s.fg).alpha || 1 : 1),
    selection: s.selection,
    source,
    sourceOffset,
  });
  path = new StrokePath(Math.max(1, st.brushSize * st.spacing), st.smoothing);
  stamp(path.add(toLocal(layer, p)), p.pressure);
  return true;
}

function stamp(pts: { x: number; y: number }[], pressure: number): void {
  if (!session || !layer) return;
  const s = getState();
  const st = s.settings;
  const color = editsMask(layer) ? '#ffffff' : s.fg;
  const size = Math.max(1, st.brushSize * (pressure > 0 && pressure !== 0.5 ? 0.3 + pressure * 0.7 : 1));
  for (const q of pts) session.dab(q.x, q.y, size, st.hardness, color, st.flow);
  if (pts.length) {
    session.composite();
    liveUpdate(layer);
  }
}

function endSession(label: string): void {
  if (session && layer && path) {
    stamp(path.end(), 1);
    finishEdit(layer, label);
  }
  session = null;
  path = null;
  layer = null;
}

function strokeTool(mode: 'paint' | 'erase' | 'replace', label: string): ToolHandler {
  return {
    down: (p) => void startSession(p, mode),
    move: (p) => {
      if (session && layer && path) stamp(path.add(toLocal(layer, p)), p.pressure);
    },
    up: () => endSession(label),
    hover: (p) => {
      overlay.brushPos = { x: p.x, y: p.y };
    },
  };
}

/** Matita pixel-perfect: Bresenham, nessun anti-alias, rimozione degli angoli a "L". */
function pencilPixel(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = Math.max(1, Math.round(size));
  ctx.fillRect(Math.round(x - s / 2 + 0.01), Math.round(y - s / 2 + 0.01), s, s);
}

let pencilPending: { x: number; y: number }[] = [];
let pencilSession: StrokeSession | null = null;

const pencil: ToolHandler = {
  down: (p) => {
    layer = guardPaintable();
    if (!layer) return;
    const s = getState();
    const target = paintTarget(layer);
    const erase = editsMask(layer) && maskPaintColor(s.fg).erase;
    pencilSession = new StrokeSession({ layer, target, mode: erase ? 'erase' : 'paint', opacity: s.settings.opacity, selection: s.selection });
    const l = toLocal(layer, p);
    lastPt = { x: Math.floor(l.x), y: Math.floor(l.y) };
    pencilPending = [lastPt];
    drawPencil([lastPt]);
  },
  move: (p) => {
    if (!layer || !pencilSession || !lastPt) return;
    const l = toLocal(layer, p);
    const to = { x: Math.floor(l.x), y: Math.floor(l.y) };
    const pts: { x: number; y: number }[] = [];
    let x0 = lastPt.x;
    let y0 = lastPt.y;
    const dx = Math.abs(to.x - x0);
    const dy = -Math.abs(to.y - y0);
    const sx = x0 < to.x ? 1 : -1;
    const sy = y0 < to.y ? 1 : -1;
    let err = dx + dy;
    while (!(x0 === to.x && y0 === to.y)) {
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
      pts.push({ x: x0, y: y0 });
    }
    lastPt = to;
    const out: { x: number; y: number }[] = [];
    for (const q of pts) {
      pencilPending.push(q);
      // pixel-perfect: se il punto centrale forma una "L" lo si scarta
      if (pencilPending.length >= 3) {
        const [a, b, c] = pencilPending.slice(-3);
        const isL = (b.x === a.x || b.y === a.y) && (b.x === c.x || b.y === c.y) && a.x !== c.x && a.y !== c.y;
        if (isL && getState().settings.brushSize <= 1) pencilPending.splice(pencilPending.length - 2, 1);
        else out.push(pencilPending[pencilPending.length - 2]);
      }
    }
    drawPencil(out);
  },
  up: () => {
    if (pencilPending.length) drawPencil([pencilPending[pencilPending.length - 1]]);
    if (layer) finishEdit(layer, 'Matita');
    pencilSession = null;
    pencilPending = [];
    layer = null;
  },
  hover: (p) => {
    overlay.brushPos = { x: p.x, y: p.y };
  },
};

function drawPencil(pts: { x: number; y: number }[]): void {
  if (!pencilSession || !layer || !pts.length) return;
  const s = getState();
  const bctx = ctx2d(pencilSession.buffer);
  bctx.globalAlpha = 1;
  bctx.fillStyle = editsMask(layer) ? '#ffffff' : s.fg;
  for (const q of pts) pencilPixel(bctx, q.x + 0.5, q.y + 0.5, s.settings.brushSize);
  pencilSession.composite();
  liveUpdate(layer);
}

/** Pennello miscela: trascina i pixel sottostanti e mescola il colore con un serbatoio. */
let reservoir: [number, number, number] = [0, 0, 0];
const mixer: ToolHandler = {
  down: (p) => {
    layer = guardPixels();
    if (!layer) return;
    const s = getState();
    reservoir = hexToRgb(s.fg);
    path = new StrokePath(Math.max(1, s.settings.brushSize * 0.15), s.settings.smoothing);
    const l = toLocal(layer, p);
    lastPt = l;
    path.add(l);
  },
  move: (p) => {
    if (!layer || !path || !lastPt) return;
    const s = getState();
    const st = s.settings;
    const target = paintTarget(layer);
    const ctx = ctx2d(target);
    const fg = hexToRgb(s.fg);
    for (const q of path.add(toLocal(layer, p))) {
      const r = st.brushSize / 2;
      const [sr, sg, sb, sa] = sampleAverage(target, q.x, q.y, r * 0.6);
      if (sa > 0.05) reservoir = reservoir.map((v, i) => v + ([sr, sg, sb][i] - v) * st.mixerWet) as [number, number, number];
      reservoir = reservoir.map((v, i) => v + (fg[i] - v) * st.mixerLoad * 0.15) as [number, number, number];
      // sbavatura: copia l'area precedente nella nuova posizione
      const size = Math.ceil(st.brushSize);
      const smear = ctx.getImageData(Math.round(lastPt.x - size / 2), Math.round(lastPt.y - size / 2), size, size);
      const tmp = document.createElement('canvas');
      tmp.width = size;
      tmp.height = size;
      const tctx = ctx2d(tmp);
      tctx.putImageData(smear, 0, 0);
      tctx.globalCompositeOperation = 'destination-in';
      tctx.drawImage(getTip(size, st.hardness), -1, -1);
      if (s.selection) {
        tctx.globalCompositeOperation = 'destination-in';
        tctx.drawImage(s.selection.canvas, s.selection.x - layer.x - Math.round(q.x - size / 2), s.selection.y - layer.y - Math.round(q.y - size / 2));
      }
      ctx.save();
      ctx.globalAlpha = st.mixerWet * st.flow;
      ctx.drawImage(tmp, Math.round(q.x - size / 2), Math.round(q.y - size / 2));
      ctx.globalAlpha = (1 - st.mixerWet * 0.7) * st.flow * st.opacity * 0.5;
      const tip = getTip(size, st.hardness, rgbToHex(reservoir[0], reservoir[1], reservoir[2]));
      if (s.selection) {
        const masked = document.createElement('canvas');
        masked.width = tip.width;
        masked.height = tip.height;
        const mctx = ctx2d(masked);
        mctx.drawImage(tip, 0, 0);
        mctx.globalCompositeOperation = 'destination-in';
        mctx.drawImage(s.selection.canvas, s.selection.x - layer.x - (q.x - tip.width / 2), s.selection.y - layer.y - (q.y - tip.height / 2));
        ctx.drawImage(masked, q.x - tip.width / 2, q.y - tip.height / 2);
      } else ctx.drawImage(tip, q.x - tip.width / 2, q.y - tip.height / 2);
      ctx.restore();
      lastPt = q;
    }
    liveUpdate(layer);
  },
  up: () => {
    if (layer) finishEdit(layer, 'Pennello miscela');
    layer = null;
    path = null;
    lastPt = null;
  },
  hover: (p) => {
    overlay.brushPos = { x: p.x, y: p.y };
  },
};

/** Gomma magica: rende trasparente l'area di colore simile (flood fill con tolleranza). */
const magicEraser: ToolHandler = {
  down: (p) => {
    const l = guardPixels();
    if (!l) return;
    const s = getState();
    const target = paintTarget(l);
    const ctx = ctx2d(target);
    const img = ctx.getImageData(0, 0, target.width, target.height);
    const lp = toLocal(l, p);
    const mask = floodFillMask(img, lp.x, lp.y, { tolerance: s.settings.tolerance, contiguous: s.settings.contiguous });
    const sel = s.selection ? selectionMaskArray(s.selection, l) : null;
    let count = 0;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      const k = sel ? sel[i] / 255 : 1;
      if (k <= 0) continue;
      img.data[i * 4 + 3] = img.data[i * 4 + 3] * (1 - k * s.settings.opacity);
      count++;
    }
    if (!count) {
      s.toast('info', 'Nessun pixel corrispondente da cancellare.');
      return;
    }
    ctx.putImageData(img, 0, 0);
    finishEdit(l, 'Gomma magica');
  },
};

export const brushHandlers: Partial<Record<ToolId, ToolHandler>> = {
  brush: strokeTool('paint', 'Pennello'),
  eraser: strokeTool('erase', 'Gomma'),
  'history-brush': strokeTool('replace', 'Pennello storia'),
  pencil,
  'mixer-brush': mixer,
  'magic-eraser': magicEraser,
};
