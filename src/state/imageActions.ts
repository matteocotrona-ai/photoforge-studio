import type { Layer } from '../types/document';
import { requestRender } from '../engine/canvasEngine';
import { compositeArtboard } from '../engine/compositing';
import { resampleMask } from '../engine/maskUtils';
import { contentBounds, createCanvas, ctx2d } from '../engine/canvasUtils';
import { renderLayerContent } from '../engine/layerRender';
import { worldBounds } from '../engine/selection';
import { applyCrop } from '../tools/viewAndCropTools';
import { activeArtboard } from './layerActions';
import { getState, useEditorStore } from './useEditorStore';

/** Menu Immagine: dimensione immagine, dimensione quadro, rotazione/riflessione del quadro, rifila. */

function scaleCanvas(src: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const out = createCanvas(w, h);
  const ctx = ctx2d(out);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, out.width, out.height);
  return out;
}

/** Ricampiona l'intero documento (tutte le tavole e i livelli). */
export function resizeImage(newW: number, newH: number): void {
  const s = getState();
  const sx = newW / s.doc.width;
  const sy = newH / s.doc.height;
  if (!isFinite(sx) || !isFinite(sy) || sx <= 0 || sy <= 0) return;
  const layers: Layer[] = s.doc.layers.map((l) => {
    const w = l.canvas.width;
    const h = l.canvas.height;
    const cx = (l.x + w / 2) * sx;
    const cy = (l.y + h / 2) * sy;
    if (l.type === 'raster') {
      const nw = Math.max(1, Math.round(w * sx));
      const nh = Math.max(1, Math.round(h * sy));
      return {
        ...l,
        canvas: scaleCanvas(l.canvas, nw, nh),
        mask: l.mask ? scaleCanvas(l.mask, nw, nh) : null,
        x: Math.round(cx - nw / 2),
        y: Math.round(cy - nh / 2),
      };
    }
    const k = Math.sqrt(sx * sy);
    const next: Layer = { ...l };
    if (l.text) next.text = { ...l.text, fontSize: Math.max(1, l.text.fontSize * k) };
    if (l.shape) next.shape = { ...l.shape, w: Math.round(l.shape.w * sx), h: Math.round(l.shape.h * sy), strokeWidth: l.shape.strokeWidth * k };
    if (l.smart) next.smart = { ...l.smart, w: Math.max(1, Math.round(l.smart.w * sx)), h: Math.max(1, Math.round(l.smart.h * sy)) };
    if (l.frame) next.frame = { ...l.frame, w: Math.max(1, Math.round(l.frame.w * sx)), h: Math.max(1, Math.round(l.frame.h * sy)) };
    next.canvas = renderLayerContent(next);
    next.mask = l.mask ? resampleMask(l.mask, next.canvas.width, next.canvas.height) : null;
    next.x = Math.round(cx - next.canvas.width / 2);
    next.y = Math.round(cy - next.canvas.height / 2);
    return next;
  });
  s.patchDoc({
    width: newW,
    height: newH,
    layers,
    artboards: s.doc.artboards.map((a) => ({ ...a, x: Math.round(a.x * sx), y: Math.round(a.y * sy), width: Math.round(a.width * sx), height: Math.round(a.height * sy) })),
    slices: s.doc.slices.map((sl) => ({ ...sl, x: Math.round(sl.x * sx), y: Math.round(sl.y * sy), w: Math.round(sl.w * sx), h: Math.round(sl.h * sy) })),
    paths: s.doc.paths.map((p) => ({
      ...p,
      points: p.points.map((pt) => ({ ...pt, x: pt.x * sx, y: pt.y * sy, inX: pt.inX * sx, inY: pt.inY * sy, outX: pt.outX * sx, outY: pt.outY * sy })),
    })),
  });
  useEditorStore.setState({ selection: null });
  for (const l of getState().doc.layers) getState().touchLayer(l.id);
  requestRender();
  getState().commit('Dimensione immagine');
  getState().fitToScreen();
}

export type Anchor = 'tl' | 't' | 'tr' | 'l' | 'c' | 'r' | 'bl' | 'b' | 'br';

/** Dimensione quadro della tavola attiva con punto di ancoraggio. */
export function canvasSize(newW: number, newH: number, anchor: Anchor): void {
  const s = getState();
  const active = s.activeLayer();
  const ab = s.doc.artboards.find((a) => a.id === active?.artboardId) ?? s.doc.artboards[0];
  const fx = anchor.includes('l') ? 0 : anchor.includes('r') ? 1 : 0.5;
  const fy = anchor.startsWith('t') ? 0 : anchor.startsWith('b') ? 1 : 0.5;
  const x = ab.x - (newW - ab.width) * fx;
  const y = ab.y - (newH - ab.height) * fy;
  applyCrop({ x, y, w: newW, h: newH });
}

/** Ruota o riflette l'intero quadro (tutte le tavole) attorno al centro del mondo. */
export function transformCanvas(op: 'rot-90' | 'rot-270' | 'rot-180' | 'flip-h' | 'flip-v'): void {
  const s = getState();
  const b = worldBounds(s.doc);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const angle = op === 'rot-90' ? Math.PI / 2 : op === 'rot-270' ? -Math.PI / 2 : op === 'rot-180' ? Math.PI : 0;
  const mapPt = (x: number, y: number) => {
    if (op === 'flip-h') return { x: 2 * cx - x, y };
    if (op === 'flip-v') return { x, y: 2 * cy - y };
    const dx = x - cx;
    const dy = y - cy;
    return { x: cx + dx * Math.cos(angle) - dy * Math.sin(angle), y: cy + dx * Math.sin(angle) + dy * Math.cos(angle) };
  };
  const swap = op === 'rot-90' || op === 'rot-270';
  const xform = (src: HTMLCanvasElement) => {
    const out = createCanvas(swap ? src.height : src.width, swap ? src.width : src.height);
    const ctx = ctx2d(out);
    ctx.translate(out.width / 2, out.height / 2);
    if (op === 'flip-h') ctx.scale(-1, 1);
    else if (op === 'flip-v') ctx.scale(1, -1);
    else ctx.rotate(angle);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    return out;
  };
  const layers = s.doc.layers.map((l) => {
    const c = mapPt(l.x + l.canvas.width / 2, l.y + l.canvas.height / 2);
    if (l.type === 'raster') {
      const canvas = xform(l.canvas);
      return { ...l, canvas, mask: l.mask ? xform(l.mask) : null, x: Math.round(c.x - canvas.width / 2), y: Math.round(c.y - canvas.height / 2) };
    }
    const rotation = op.startsWith('flip') ? -l.rotation : l.rotation + angle;
    return { ...l, rotation, x: Math.round(c.x - l.canvas.width / 2), y: Math.round(c.y - l.canvas.height / 2) };
  });
  const mapRect = (r: { x: number; y: number; w: number; h: number }) => {
    const c = mapPt(r.x + r.w / 2, r.y + r.h / 2);
    const w = swap ? r.h : r.w;
    const h = swap ? r.w : r.h;
    return { x: Math.round(c.x - w / 2), y: Math.round(c.y - h / 2), w, h };
  };
  const artboards = s.doc.artboards.map((a) => {
    const r = mapRect({ x: a.x, y: a.y, w: a.width, h: a.height });
    return { ...a, x: r.x, y: r.y, width: r.w, height: r.h };
  });
  const slices = s.doc.slices.map((sl) => ({ ...sl, ...mapRect(sl) }));
  const paths = s.doc.paths.map((p) => ({
    ...p,
    points: p.points.map((pt) => {
      const a = mapPt(pt.x, pt.y);
      const i = mapPt(pt.inX, pt.inY);
      const o = mapPt(pt.outX, pt.outY);
      return { ...pt, x: a.x, y: a.y, inX: i.x, inY: i.y, outX: o.x, outY: o.y };
    }),
  }));
  s.patchDoc({ layers, artboards, slices, paths, width: swap ? s.doc.height : s.doc.width, height: swap ? s.doc.width : s.doc.height });
  useEditorStore.setState({ selection: null });
  for (const l of getState().doc.layers) getState().touchLayer(l.id);
  requestRender();
  getState().commit(op.startsWith('flip') ? 'Rifletti quadro' : 'Ruota quadro');
  getState().fitToScreen();
}

/** Rifila: ritaglia la tavola attiva ai suoi pixel non trasparenti (senza il colore di sfondo della tavola). */
export function trimTransparent(): void {
  const s = getState();
  const ab = activeArtboard();
  const b = contentBounds(compositeArtboard(s.doc, ab, {}, false));
  if (!b) {
    s.toast('info', 'La tavola è vuota: niente da rifilare.');
    return;
  }
  applyCrop({ x: ab.x + b.x, y: ab.y + b.y, w: b.w, h: b.h });
}

export function setArtboardBackground(color: string): void {
  const s = getState();
  const active = s.activeLayer();
  const ab = s.doc.artboards.find((a) => a.id === active?.artboardId) ?? s.doc.artboards[0];
  s.patchDoc({ artboards: s.doc.artboards.map((a) => (a.id === ab.id ? { ...a, background: color } : a)) });
  s.commit('Sfondo tavola');
}
