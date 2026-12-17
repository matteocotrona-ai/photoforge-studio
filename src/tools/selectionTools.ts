import type { Point, SelectionMode, ToolId } from '../types/tools';
import { getCompositeImageData, requestViewRender } from '../engine/canvasEngine';
import { createCanvas, ctx2d } from '../engine/canvasUtils';
import { layerWorldImage } from '../engine/compositing';
import { floodFillMask, maskToCanvas } from '../engine/floodFill';
import { rectFromPoints } from '../engine/geometry';
import { buildSelection, combineSelection, featherSelection, polygonMask, shapeMask, worldBounds, type RawMask } from '../engine/selection';
import { getState } from '../state/useEditorStore';
import { overlay } from './toolState';
import type { ToolHandler, ToolPointer } from './toolUtils';

/** Selezione rettangolare/ellittica (M), Lazo/poligonale/magnetico (L), Selezione rapida e Bacchetta magica (W). */

function modeFor(p: ToolPointer): SelectionMode {
  if (p.shift && p.alt) return 'intersect';
  if (p.shift) return 'add';
  if (p.alt) return 'subtract';
  return getState().settings.selectionMode;
}

function applyMask(mask: RawMask, mode: SelectionMode, label: string): void {
  const s = getState();
  // la sfumatura riguarda la nuova forma, qualunque sia la modalità di combinazione
  let shape = mask;
  if (s.settings.feather > 0) {
    const raw = buildSelection(mask.canvas, mask.x, mask.y);
    const soft = raw ? featherSelection(raw, s.settings.feather) : null;
    if (soft) shape = { canvas: soft.canvas, x: soft.x, y: soft.y };
  }
  const sel = combineSelection(s.doc, s.selection, shape, mode);
  s.setSelection(sel);
  s.commit(sel ? label : 'Deseleziona');
}

let start: Point | null = null;
let mode: SelectionMode = 'new';

function marquee(ellipse: boolean): ToolHandler {
  return {
    down: (p) => {
      start = { x: p.x, y: p.y };
      mode = modeFor(p);
      overlay.marquee = { x: p.x, y: p.y, w: 0, h: 0, ellipse };
    },
    move: (p) => {
      if (!start) return;
      const r = rectFromPoints(start, p, p.shift && mode === 'new', p.alt && mode === 'new');
      overlay.marquee = { ...r, ellipse };
      requestViewRender();
    },
    up: (p) => {
      if (!start) return;
      const r = rectFromPoints(start, p, p.shift && mode === 'new', p.alt && mode === 'new');
      overlay.marquee = null;
      start = null;
      const s = getState();
      if (r.w < 1 || r.h < 1) {
        if (mode === 'new' && s.selection) {
          s.setSelection(null);
          s.commit('Deseleziona');
        }
        requestViewRender();
        return;
      }
      const m = shapeMask(
        s.doc,
        (ctx) => {
          ctx.beginPath();
          if (ellipse) ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
          else ctx.rect(Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h));
          ctx.fill();
        },
        s.settings.antiAlias || !ellipse,
      );
      applyMask(m, mode, ellipse ? 'Selezione ellittica' : 'Selezione rettangolare');
    },
  };
}

const lasso: ToolHandler = {
  down: (p) => {
    mode = modeFor(p);
    overlay.lassoPts = [{ x: p.x, y: p.y }];
  },
  move: (p) => {
    const last = overlay.lassoPts[overlay.lassoPts.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) * getState().view.zoom > 1.5) overlay.lassoPts.push({ x: p.x, y: p.y });
    requestViewRender();
  },
  up: () => {
    const pts = overlay.lassoPts;
    overlay.lassoPts = [];
    if (pts.length > 2) applyMask(polygonMask(getState().doc, pts, getState().settings.antiAlias), mode, 'Lazo');
    requestViewRender();
  },
};

function closePoly(label: string): boolean {
  const pts = overlay.lassoPts;
  overlay.lassoPts = [];
  overlay.lassoLive = null;
  if (pts.length > 2) applyMask(polygonMask(getState().doc, pts, getState().settings.antiAlias), mode, label);
  requestViewRender();
  return true;
}

const lassoPoly: ToolHandler = {
  down: (p) => {
    const pts = overlay.lassoPts;
    if (!pts.length) mode = modeFor(p);
    const first = pts[0];
    if (first && pts.length > 2 && Math.hypot(p.x - first.x, p.y - first.y) * getState().view.zoom < 8) {
      closePoly('Lazo poligonale');
      return;
    }
    pts.push({ x: p.x, y: p.y });
    requestViewRender();
  },
  hover: (p) => {
    if (overlay.lassoPts.length) {
      overlay.lassoLive = { x: p.x, y: p.y };
      requestViewRender();
    }
  },
  dblclick: () => void closePoly('Lazo poligonale'),
  enter: () => (overlay.lassoPts.length ? closePoly('Lazo poligonale') : false),
  cancel: () => {
    if (!overlay.lassoPts.length) return false;
    overlay.lassoPts = [];
    overlay.lassoLive = null;
    requestViewRender();
    return true;
  },
};

/** Lazo magnetico: mappa del gradiente (Sobel) del composito e aggancio al massimo contrasto locale. */
let edgeMap: { mag: Float32Array; w: number; h: number; ox: number; oy: number } | null = null;

function buildEdgeMap(): void {
  const img = getCompositeImageData();
  const b = worldBounds(getState().doc);
  const { width: w, height: h, data } = img;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  const mag = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = -lum[i - w - 1] - 2 * lum[i - 1] - lum[i + w - 1] + lum[i - w + 1] + 2 * lum[i + 1] + lum[i + w + 1];
      const gy = -lum[i - w - 1] - 2 * lum[i - w] - lum[i - w + 1] + lum[i + w - 1] + 2 * lum[i + w] + lum[i + w + 1];
      mag[i] = Math.hypot(gx, gy);
    }
  edgeMap = { mag, w, h, ox: b.x, oy: b.y };
}

function snapToEdge(p: Point): Point {
  if (!edgeMap) return p;
  const r = getState().settings.magneticWidth;
  const { mag, w, h, ox, oy } = edgeMap;
  const cx = Math.round(p.x - ox);
  const cy = Math.round(p.y - oy);
  let best = -1;
  let bp = p;
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= w || y >= h || dx * dx + dy * dy > r * r) continue;
      const v = mag[y * w + x] - Math.hypot(dx, dy) * 2;
      if (v > best) {
        best = v;
        bp = { x: x + ox, y: y + oy };
      }
    }
  return best > 20 ? bp : p;
}

const lassoMagnetic: ToolHandler = {
  down: (p) => {
    if (!overlay.lassoPts.length) {
      mode = modeFor(p);
      buildEdgeMap();
    } else {
      const first = overlay.lassoPts[0];
      if (overlay.lassoPts.length > 2 && Math.hypot(p.x - first.x, p.y - first.y) * getState().view.zoom < 10) {
        closePoly('Lazo magnetico');
        return;
      }
    }
    overlay.lassoPts.push(snapToEdge(p));
    requestViewRender();
  },
  move: (p) => lassoMagnetic.hover?.(p),
  hover: (p) => {
    if (!overlay.lassoPts.length) return;
    const snapped = snapToEdge(p);
    const last = overlay.lassoPts[overlay.lassoPts.length - 1];
    const freq = getState().settings.magneticFrequency;
    if (Math.hypot(snapped.x - last.x, snapped.y - last.y) > Math.max(3, 60 - freq * 0.5)) overlay.lassoPts.push(snapped);
    overlay.lassoLive = snapped;
    requestViewRender();
  },
  dblclick: () => void closePoly('Lazo magnetico'),
  enter: () => (overlay.lassoPts.length ? closePoly('Lazo magnetico') : false),
  cancel: () => lassoPoly.cancel?.() ?? false,
};

/** Immagine da campionare: composito o solo livello attivo. */
function sampleImage(): ImageData {
  const s = getState();
  const layer = s.activeLayer();
  if (s.settings.sampleAllLayers || !layer) return getCompositeImageData();
  return layerWorldImage(s.doc, layer);
}

const magicWand: ToolHandler = {
  down: (p) => {
    const s = getState();
    const img = sampleImage();
    const b = worldBounds(s.doc);
    const mask = floodFillMask(img, p.x - b.x, p.y - b.y, { tolerance: s.settings.tolerance, contiguous: s.settings.contiguous });
    applyMask({ canvas: maskToCanvas(mask, img.width, img.height), x: b.x, y: b.y }, modeFor(p), 'Bacchetta magica');
  },
};

/** Selezione rapida: pennello che espande la selezione alle aree di colore simile vicino al tratto. */
let qsImg: ImageData | null = null;
let qsAcc: HTMLCanvasElement | null = null;
let qsRef: [number, number, number, number] | null = null;
function quickDab(p: Point): void {
  const s = getState();
  if (!qsImg || !qsAcc) return;
  const b = worldBounds(s.doc);
  const size = s.settings.brushSize;
  const lx = p.x - b.x;
  const ly = p.y - b.y;
  const i = (Math.floor(ly) * qsImg.width + Math.floor(lx)) * 4;
  if (i < 0 || i >= qsImg.data.length) return;
  const here: [number, number, number, number] = [qsImg.data[i], qsImg.data[i + 1], qsImg.data[i + 2], qsImg.data[i + 3]];
  qsRef = qsRef ? (qsRef.map((v, k) => v * 0.85 + here[k] * 0.15) as [number, number, number, number]) : here;
  const lim = { x: lx - size * 2, y: ly - size * 2, w: size * 4, h: size * 4 };
  const mask = floodFillMask(qsImg, lx, ly, { tolerance: Math.max(12, s.settings.tolerance), contiguous: true, limit: lim, refColor: qsRef });
  const mc = maskToCanvas(mask, qsImg.width, qsImg.height);
  const ctx = ctx2d(qsAcc);
  ctx.drawImage(mc, 0, 0);
  ctx.beginPath();
  ctx.arc(lx, ly, size / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
}

let qsBase: ReturnType<typeof combineSelection> = null;
const quickSelect: ToolHandler = {
  down: (p) => {
    const s = getState();
    mode = p.alt ? 'subtract' : s.selection ? 'add' : 'new';
    qsBase = s.selection;
    qsImg = sampleImage();
    qsAcc = createCanvas(qsImg.width, qsImg.height);
    qsRef = null;
    quickDab(p);
    overlay.quickSelectPath = [{ x: p.x, y: p.y }];
    quickPreview();
  },
  move: (p) => {
    const last = overlay.quickSelectPath[overlay.quickSelectPath.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < getState().settings.brushSize / 4) return;
    overlay.quickSelectPath.push({ x: p.x, y: p.y });
    quickDab(p);
    quickPreview();
  },
  up: () => {
    const s = getState();
    if (qsAcc) {
      const b = worldBounds(s.doc);
      s.setSelection(qsBase);
      applyMask({ canvas: qsAcc, x: b.x, y: b.y }, mode, 'Selezione rapida');
    }
    qsBase = null;
    qsImg = null;
    qsAcc = null;
    overlay.quickSelectPath = [];
  },
};

/** Anteprima live: la selezione nello store viene aggiornata durante il tratto (senza cronologia). */
function quickPreview(): void {
  const s = getState();
  if (!qsAcc) return;
  const b = worldBounds(s.doc);
  s.setSelection(combineSelection(s.doc, qsBase, { canvas: qsAcc, x: b.x, y: b.y }, mode));
}

export const selectionHandlers: Partial<Record<ToolId, ToolHandler>> = {
  'marquee-rect': marquee(false),
  'marquee-ellipse': marquee(true),
  lasso,
  'lasso-poly': lassoPoly,
  'lasso-magnetic': lassoMagnetic,
  'magic-wand': magicWand,
  'quick-select': quickSelect,
};
