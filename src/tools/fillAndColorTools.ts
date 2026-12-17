import type { Point, ToolId } from '../types/tools';
import { getComposite, requestViewRender } from '../engine/canvasEngine';
import { createCanvas, ctx2d, rgbToHex } from '../engine/canvasUtils';
import { floodFillMask, maskToCanvas } from '../engine/floodFill';
import { clipToSelection, selectionMaskArray, worldBounds } from '../engine/selection';
import { guardPaintable } from '../state/layerActions';
import { editsMask } from '../state/maskActions';
import { getState, useEditorStore } from '../state/useEditorStore';
import { overlay } from './toolState';
import { finishEdit, maskPaintColor, paintTarget, toLocal, type ToolHandler } from './toolUtils';

/** Secchiello (G), Sfumatura lineare/radiale (Shift+G), Contagocce (I), Righello di misurazione. */

const bucket: ToolHandler = {
  down: (p) => {
    const layer = guardPaintable();
    if (!layer) return;
    const s = getState();
    const target = paintTarget(layer);
    let maskCanvas: HTMLCanvasElement;
    if (s.settings.sampleAllLayers && !editsMask(layer)) {
      const comp = getComposite();
      const img = ctx2d(comp).getImageData(0, 0, comp.width, comp.height);
      const b = worldBounds(s.doc);
      const m = floodFillMask(img, p.x - b.x, p.y - b.y, { tolerance: s.settings.tolerance, contiguous: s.settings.contiguous });
      const world = maskToCanvas(m, img.width, img.height);
      maskCanvas = createCanvas(target.width, target.height);
      ctx2d(maskCanvas).drawImage(world, b.x - layer.x, b.y - layer.y);
    } else {
      const img = ctx2d(target).getImageData(0, 0, target.width, target.height);
      const lp = toLocal(layer, p);
      maskCanvas = maskToCanvas(
        floodFillMask(img, lp.x, lp.y, { tolerance: s.settings.tolerance, contiguous: s.settings.contiguous }),
        target.width,
        target.height,
      );
    }
    const fill = createCanvas(target.width, target.height);
    const fctx = ctx2d(fill);
    fctx.fillStyle = editsMask(layer) ? '#ffffff' : s.fg;
    fctx.fillRect(0, 0, fill.width, fill.height);
    fctx.globalCompositeOperation = 'destination-in';
    fctx.drawImage(maskCanvas, 0, 0);
    clipToSelection(fill, s.selection, layer);
    const ctx = ctx2d(target);
    ctx.save();
    ctx.globalAlpha = s.settings.opacity;
    if (editsMask(layer) && maskPaintColor(s.fg).erase) ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(fill, 0, 0);
    ctx.restore();
    finishEdit(layer, 'Secchiello');
  },
};

let gStart: Point | null = null;
const gradient: ToolHandler = {
  down: (p) => {
    if (!guardPaintable()) return;
    gStart = { x: p.x, y: p.y };
    overlay.gradient = { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
  },
  move: (p) => {
    if (!gStart) return;
    let x2 = p.x;
    let y2 = p.y;
    if (p.shift) {
      const ang = Math.round(Math.atan2(y2 - gStart.y, x2 - gStart.x) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(x2 - gStart.x, y2 - gStart.y);
      x2 = gStart.x + Math.cos(ang) * len;
      y2 = gStart.y + Math.sin(ang) * len;
    }
    overlay.gradient = { x1: gStart.x, y1: gStart.y, x2, y2 };
    requestViewRender();
  },
  up: () => {
    const g = overlay.gradient;
    overlay.gradient = null;
    gStart = null;
    const layer = guardPaintable();
    if (!g || !layer || Math.hypot(g.x2 - g.x1, g.y2 - g.y1) < 1) {
      requestViewRender();
      return;
    }
    const s = getState();
    const target = paintTarget(layer);
    const a = toLocal(layer, { x: g.x1, y: g.y1 });
    const b = toLocal(layer, { x: g.x2, y: g.y2 });
    const tmp = createCanvas(target.width, target.height);
    const tctx = ctx2d(tmp);
    const grad =
      s.settings.gradientKind === 'linear'
        ? tctx.createLinearGradient(a.x, a.y, b.x, b.y)
        : tctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, Math.hypot(b.x - a.x, b.y - a.y));
    const c1 = editsMask(layer) ? '#ffffff' : s.fg;
    const c2 = editsMask(layer) ? '#000000' : s.bg;
    grad.addColorStop(0, s.settings.gradientReverse ? c2 : c1);
    grad.addColorStop(1, s.settings.gradientReverse ? c1 : c2);
    tctx.fillStyle = grad;
    tctx.fillRect(0, 0, tmp.width, tmp.height);
    const ctx = ctx2d(target);
    if (editsMask(layer)) {
      // sulla maschera la sfumatura definisce la visibilità (luminanza -> alpha),
      // mescolata con la maschera esistente in proporzione a selezione × opacità
      const g = tctx.getImageData(0, 0, tmp.width, tmp.height).data;
      const img = ctx.getImageData(0, 0, target.width, target.height);
      const sel = s.selection ? selectionMaskArray(s.selection, layer) : null;
      const opacity = s.settings.opacity;
      for (let i = 0, p = 0; i < img.data.length; i += 4, p++) {
        const k = (sel ? sel[p] / 255 : 1) * opacity;
        if (k <= 0) continue;
        const want = (g[i] * 0.299 + g[i + 1] * 0.587 + g[i + 2] * 0.114) * (g[i + 3] / 255);
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = img.data[i + 3] + (want - img.data[i + 3]) * k;
      }
      ctx.putImageData(img, 0, 0);
    } else {
      clipToSelection(tmp, s.selection, layer);
      ctx.save();
      ctx.globalAlpha = s.settings.opacity;
      ctx.drawImage(tmp, 0, 0);
      ctx.restore();
    }
    finishEdit(layer, 'Sfumatura');
  },
};

function pick(p: { x: number; y: number }, alt: boolean): void {
  const s = getState();
  const comp = getComposite();
  const b = worldBounds(s.doc);
  const x = Math.floor(p.x - b.x);
  const y = Math.floor(p.y - b.y);
  if (x < 0 || y < 0 || x >= comp.width || y >= comp.height) return;
  const d = ctx2d(comp).getImageData(x, y, 1, 1).data;
  if (d[3] === 0) return;
  const hex = rgbToHex(d[0], d[1], d[2]);
  if (alt) s.setBg(hex);
  else s.setFg(hex);
}

const eyedropper: ToolHandler = {
  down: (p) => pick(p, p.alt),
  move: (p) => pick(p, p.alt),
};

let rStart: Point | null = null;
const ruler: ToolHandler = {
  down: (p) => {
    rStart = { x: p.x, y: p.y };
    getState().setCursor({ x: p.x, y: p.y });
    setMeasure(p.x, p.y, p.x, p.y);
  },
  move: (p) => {
    if (!rStart) return;
    let x2 = p.x;
    let y2 = p.y;
    if (p.shift) {
      const ang = Math.round(Math.atan2(y2 - rStart.y, x2 - rStart.x) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(x2 - rStart.x, y2 - rStart.y);
      x2 = rStart.x + Math.cos(ang) * len;
      y2 = rStart.y + Math.sin(ang) * len;
    }
    setMeasure(rStart.x, rStart.y, x2, y2);
  },
  up: () => {
    rStart = null;
  },
  cancel: () => {
    if (!getState().measure) return false;
    useEditorStore.setState({ measure: null });
    return true;
  },
};

function setMeasure(x1: number, y1: number, x2: number, y2: number): void {
  useEditorStore.setState({ measure: { x1, y1, x2, y2 } });
}

export const fillHandlers: Partial<Record<ToolId, ToolHandler>> = {
  bucket,
  gradient,
  eyedropper,
  ruler,
};
