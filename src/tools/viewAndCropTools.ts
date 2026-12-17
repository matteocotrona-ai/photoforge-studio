import type { CropRect, Point, ToolId } from '../types/tools';
import { requestRender, requestViewRender } from '../engine/canvasEngine';
import { uid } from '../engine/canvasUtils';
import { HANDLES, type HandleId, rectFromPoints } from '../engine/geometry';
import { activeArtboard } from '../state/layerActions';
import { getState, useEditorStore } from '../state/useEditorStore';
import { overlay } from './toolState';
import type { ToolHandler, ToolPointer } from './toolUtils';

/** Ritaglia (C) con regola dei terzi, Sezioni/Slice, Zoom (Z), Mano (H). */

type CropDrag = { kind: 'new'; start: Point } | { kind: 'move'; start: Point; orig: CropRect } | { kind: 'handle'; id: HandleId; orig: CropRect } | null;
let cropDrag: CropDrag = null;

function setCrop(c: CropRect | null): void {
  useEditorStore.setState({ crop: c });
}

function hitHandle(c: CropRect, p: Point): HandleId | null {
  const z = getState().view.zoom;
  for (const [id, fx, fy] of HANDLES) {
    if (Math.hypot(c.x + c.w * fx - p.x, c.y + c.h * fy - p.y) * z < 9) return id;
  }
  return null;
}

const crop: ToolHandler = {
  down: (p) => {
    const c = getState().crop;
    if (c) {
      const h = hitHandle(c, p);
      if (h) {
        cropDrag = { kind: 'handle', id: h, orig: { ...c } };
        return;
      }
      if (p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h) {
        cropDrag = { kind: 'move', start: { x: p.x, y: p.y }, orig: { ...c } };
        return;
      }
    }
    cropDrag = { kind: 'new', start: { x: p.x, y: p.y } };
    setCrop({ x: p.x, y: p.y, w: 0, h: 0 });
  },
  move: (p) => {
    if (!cropDrag) return;
    if (cropDrag.kind === 'new') {
      const r = rectFromPoints(cropDrag.start, p, p.shift);
      setCrop(r);
    } else if (cropDrag.kind === 'move') {
      const o = cropDrag.orig;
      setCrop({ ...o, x: o.x + p.x - cropDrag.start.x, y: o.y + p.y - cropDrag.start.y });
    } else {
      const o = cropDrag.orig;
      let x0 = o.x;
      let y0 = o.y;
      let x1 = o.x + o.w;
      let y1 = o.y + o.h;
      const id = cropDrag.id;
      if (id.includes('w')) x0 = p.x;
      if (id.includes('e')) x1 = p.x;
      if (id.includes('n')) y0 = p.y;
      if (id.includes('s')) y1 = p.y;
      if (p.shift && id.length === 2) {
        const ratio = o.w / o.h;
        const w = Math.abs(x1 - x0);
        const hgt = w / ratio;
        if (id.includes('n')) y0 = y1 - hgt;
        else y1 = y0 + hgt;
      }
      setCrop({ x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) });
    }
  },
  up: () => {
    cropDrag = null;
    const c = getState().crop;
    if (c && (c.w < 2 || c.h < 2)) setCrop(null);
  },
  enter: () => {
    const c = getState().crop;
    if (!c) return false;
    applyCrop(c);
    return true;
  },
  cancel: () => {
    if (!getState().crop) return false;
    setCrop(null);
    return true;
  },
  dblclick: () => void crop.enter?.(),
};

/** Applica il ritaglio alla tavola attiva; con una sola tavola il documento viene riportato all'origine. */
export function applyCrop(c: CropRect, label = 'Ritaglia'): void {
  const s = getState();
  const ab = activeArtboard();
  const x = Math.round(c.x);
  const y = Math.round(c.y);
  const w = Math.max(1, Math.round(c.w));
  const h = Math.max(1, Math.round(c.h));
  let artboards = s.doc.artboards.map((a) => (a.id === ab.id ? { ...a, x, y, width: w, height: h } : a));
  let layers = s.doc.layers;
  let slices = s.doc.slices;
  let paths = s.doc.paths;
  if (artboards.length === 1) {
    layers = layers.map((l) => ({ ...l, x: l.x - x, y: l.y - y }));
    slices = slices.map((sl) => ({ ...sl, x: sl.x - x, y: sl.y - y }));
    paths = paths.map((pa) => ({
      ...pa,
      points: pa.points.map((pt) => ({ ...pt, x: pt.x - x, y: pt.y - y, inX: pt.inX - x, inY: pt.inY - y, outX: pt.outX - x, outY: pt.outY - y })),
    }));
    artboards = [{ ...artboards[0], x: 0, y: 0 }];
  }
  s.patchDoc({ artboards, layers, slices, paths, width: w, height: h });
  useEditorStore.setState({ crop: null, selection: null });
  requestRender();
  s.commit(label);
  s.fitToScreen();
}

let sliceStart: Point | null = null;
const slice: ToolHandler = {
  down: (p) => {
    sliceStart = { x: p.x, y: p.y };
  },
  move: (p) => {
    if (!sliceStart) return;
    overlay.sliceDraft = rectFromPoints(sliceStart, p, p.shift);
    requestViewRender();
  },
  up: (p) => {
    if (!sliceStart) return;
    const r = rectFromPoints(sliceStart, p, p.shift);
    sliceStart = null;
    overlay.sliceDraft = null;
    if (r.w < 4 || r.h < 4) {
      requestViewRender();
      return;
    }
    const s = getState();
    const n = s.doc.slices.length + 1;
    s.patchDoc({
      slices: [...s.doc.slices, { id: uid('slice'), name: `${s.doc.name}_${String(n).padStart(2, '0')}`, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) }],
    });
    s.commit('Nuova sezione');
  },
};

const zoom: ToolHandler = {
  down: (p: ToolPointer) => {
    getState().zoomAt(p.alt ? 1 / 1.5 : 1.5, p.sx, p.sy);
  },
};

let panStart: { sx: number; sy: number; px: number; py: number } | null = null;
export const hand: ToolHandler = {
  down: (p) => {
    const v = getState().view;
    panStart = { sx: p.sx, sy: p.sy, px: v.panX, py: v.panY };
  },
  move: (p) => {
    if (!panStart) return;
    getState().setView({ panX: panStart.px + p.sx - panStart.sx, panY: panStart.py + p.sy - panStart.sy });
  },
  up: () => {
    panStart = null;
  },
  dblclick: () => getState().fitToScreen(),
};

export const viewHandlers: Partial<Record<ToolId, ToolHandler>> = { crop, slice, zoom, hand };
