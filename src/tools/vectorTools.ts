import type { PathData, PathPoint } from '../types/document';
import type { Point, ToolId } from '../types/tools';
import { requestViewRender } from '../engine/canvasEngine';
import { uid } from '../engine/canvasUtils';
import { makeAnchor, rectFromPoints } from '../engine/geometry';
import { shapePadding } from '../engine/layerRender';
import { createFrameLayer, createShapeLayer, createTextLayer, textDataFromSettings } from '../state/docFactory';
import { artboardAt, guardEditable, insertLayer, rerenderVector } from '../state/layerActions';
import { getState, useEditorStore } from '../state/useEditorStore';
import { overlay } from './toolState';
import { layerAt, type ToolHandler } from './toolUtils';

/** Penna Bézier (P), Cornice (K), Testo vettoriale (T), Forme (U). */

// ---------------- Penna ----------------
type PenDrag = { kind: 'new'; index: number } | { kind: 'anchor'; index: number } | { kind: 'in' | 'out'; index: number } | null;
let penDrag: PenDrag = null;
let penFinished = false;

function activePath(): PathData | null {
  const s = getState();
  return s.doc.paths.find((p) => p.id === s.activePathId) ?? null;
}

function savePath(path: PathData): void {
  const s = getState();
  const exists = s.doc.paths.some((p) => p.id === path.id);
  s.patchDoc({ paths: exists ? s.doc.paths.map((p) => (p.id === path.id ? path : p)) : [...s.doc.paths, path] });
  useEditorStore.setState({ activePathId: path.id });
}

function hit(a: Point, b: Point): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) * getState().view.zoom < 7;
}

const pen: ToolHandler = {
  down: (p) => {
    let path = activePath();
    if (path && (p.ctrl || p.alt)) {
      for (let i = 0; i < path.points.length; i++) {
        const pt = path.points[i];
        if (hit(p, pt)) {
          if (p.alt) {
            const pts = path.points.map((q, k) => (k === i ? { ...q, inX: q.x, inY: q.y, outX: q.x, outY: q.y, smooth: false } : q));
            savePath({ ...path, points: pts });
            getState().commit('Converti punto di ancoraggio');
            return;
          }
          penDrag = { kind: 'anchor', index: i };
          return;
        }
        if (hit(p, { x: pt.outX, y: pt.outY })) {
          penDrag = { kind: 'out', index: i };
          return;
        }
        if (hit(p, { x: pt.inX, y: pt.inY })) {
          penDrag = { kind: 'in', index: i };
          return;
        }
      }
      return;
    }
    if (!path || path.closed || penFinished) {
      path = { id: uid('path'), name: `Tracciato ${getState().doc.paths.length + 1}`, points: [], closed: false };
      penFinished = false;
    }
    if (path.points.length > 1 && hit(p, path.points[0])) {
      savePath({ ...path, closed: true });
      getState().commit('Chiudi tracciato');
      penFinished = true;
      return;
    }
    const anchor: PathPoint = makeAnchor(p.x, p.y);
    savePath({ ...path, points: [...path.points, anchor] });
    penDrag = { kind: 'new', index: path.points.length };
  },
  move: (p) => {
    const path = activePath();
    if (!path || !penDrag) return;
    const pts = path.points.map((q) => ({ ...q }));
    const pt = pts[penDrag.index];
    if (!pt) return;
    if (penDrag.kind === 'new' || penDrag.kind === 'out') {
      pt.outX = p.x;
      pt.outY = p.y;
      if (penDrag.kind === 'new' || pt.smooth) {
        pt.inX = 2 * pt.x - p.x;
        pt.inY = 2 * pt.y - p.y;
      }
      pt.smooth = !p.alt;
    } else if (penDrag.kind === 'in') {
      pt.inX = p.x;
      pt.inY = p.y;
      if (pt.smooth && !p.alt) {
        pt.outX = 2 * pt.x - p.x;
        pt.outY = 2 * pt.y - p.y;
      }
    } else {
      const dx = p.x - pt.x;
      const dy = p.y - pt.y;
      pt.x += dx;
      pt.y += dy;
      pt.inX += dx;
      pt.inY += dy;
      pt.outX += dx;
      pt.outY += dy;
    }
    savePath({ ...path, points: pts });
  },
  up: () => {
    if (penDrag) getState().commit(penDrag.kind === 'new' ? 'Punto di ancoraggio' : 'Modifica tracciato');
    penDrag = null;
  },
  hover: (p) => {
    overlay.penHover = { x: p.x, y: p.y };
    requestViewRender();
  },
  enter: () => {
    if (!activePath()) return false;
    penFinished = true;
    overlay.penHover = null;
    getState().toast('info', 'Tracciato completato: usa il pannello Tracciati per selezione, riempimento o traccia.');
    return true;
  },
  cancel: () => pen.enter?.() ?? false,
};

// ---------------- Testo ----------------
/** contenuto del testo all'apertura dell'editing: si registra nello storico solo se cambia */
let textAtStart = '';

export function startTextEditing(layerId: string, isNew: boolean): void {
  // un'altra modifica di testo in corso va confermata prima (o rimossa, se il testo è vuoto)
  const current = getState().textEditing;
  if (current && current.layerId !== layerId) commitTextEditing();
  textAtStart = JSON.stringify(getState().doc.layers.find((l) => l.id === layerId)?.text ?? null);
  useEditorStore.setState({ textEditing: { layerId, isNew }, activeLayerId: layerId });
}

const text: ToolHandler = {
  down: (p) => {
    const s = getState();
    if (s.textEditing) return;
    const hitLayer = layerAt(p, (l) => l.type === 'text');
    if (hitLayer) {
      if (!guardEditable(hitLayer)) return;
      startTextEditing(hitLayer.id, false);
      return;
    }
    const data = textDataFromSettings(s.settings, s.fg, '');
    const ab = artboardAt(p.x, p.y) ?? s.doc.artboards[0];
    const layer = createTextLayer(data, Math.round(p.x), Math.round(p.y - s.settings.fontSize * 0.6), ab);
    layer.name = 'Testo';
    insertLayer(layer);
    startTextEditing(layer.id, true);
  },
};

/** Aggiorna il testo dal vivo durante l'editing inline. */
export function setLiveText(layerId: string, value: string): void {
  const layer = getState().doc.layers.find((l) => l.id === layerId);
  if (!layer?.text) return;
  rerenderVector(layerId, { text: { ...layer.text, text: value }, name: value.split('\n')[0].slice(0, 32) || 'Testo' });
}

export function commitTextEditing(): void {
  const s = getState();
  const te = s.textEditing;
  if (!te) return;
  const layer = s.doc.layers.find((l) => l.id === te.layerId);
  useEditorStore.setState({ textEditing: null });
  if (!layer) return;
  if (!layer.text?.text.trim()) {
    s.patchDoc({ layers: s.doc.layers.filter((l) => l.id !== layer.id) });
    useEditorStore.setState({ activeLayerId: getState().doc.layers.at(-1)?.id ?? null });
    if (!te.isNew) s.commit('Elimina testo');
    return;
  }
  if (te.isNew || JSON.stringify(layer.text) !== textAtStart) s.commit(te.isNew ? 'Nuovo livello di testo' : 'Modifica testo');
}

// ---------------- Forme e cornici ----------------
let dragStart: Point | null = null;

const shape: ToolHandler = {
  down: (p) => {
    dragStart = { x: p.x, y: p.y };
  },
  move: (p) => {
    if (!dragStart) return;
    const r = rectFromPoints(dragStart, p, p.shift, p.alt);
    overlay.shapeDraft = { ...r, kind: getState().settings.shapeKind };
    requestViewRender();
  },
  up: (p) => {
    if (!dragStart) return;
    const s = getState();
    const st = s.settings;
    const isLine = st.shapeKind === 'line' || st.shapeKind === 'arrow';
    let end = { x: p.x, y: p.y };
    if (isLine && p.shift) {
      const ang = Math.round(Math.atan2(end.y - dragStart.y, end.x - dragStart.x) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(end.x - dragStart.x, end.y - dragStart.y);
      end = { x: dragStart.x + Math.cos(ang) * len, y: dragStart.y + Math.sin(ang) * len };
    }
    const r = isLine ? rectFromPoints(dragStart, end) : rectFromPoints(dragStart, end, p.shift, p.alt);
    const start = dragStart;
    dragStart = null;
    overlay.shapeDraft = null;
    if (Math.max(r.w, r.h) < 2) {
      requestViewRender();
      return;
    }
    const data = {
      kind: st.shapeKind,
      w: Math.round(r.w),
      h: Math.round(r.h),
      fill: isLine ? null : st.shapeFill ? s.fg : null,
      stroke: isLine ? s.fg : st.shapeStroke ? s.bg : null,
      strokeWidth: st.shapeStrokeWidth,
      radius: st.shapeRadius,
      flipX: end.x < start.x,
      flipY: end.y < start.y,
    };
    if (!data.fill && !data.stroke) data.fill = s.fg;
    const pad = shapePadding(data);
    const ab = artboardAt(start.x, start.y) ?? s.doc.artboards[0];
    insertLayer(createShapeLayer(data, Math.round(r.x) - pad, Math.round(r.y) - pad, ab), s.activeLayerId, 'Nuova forma');
  },
};

let framePan: { id: string; start: Point; ox: number; oy: number } | null = null;

const frame: ToolHandler = {
  down: (p) => {
    const existing = layerAt(p, (l) => l.type === 'frame');
    if (existing?.frame?.content && guardEditable(existing)) {
      framePan = { id: existing.id, start: { x: p.x, y: p.y }, ox: existing.frame.contentOffsetX, oy: existing.frame.contentOffsetY };
      getState().setActiveLayer(existing.id);
      return;
    }
    dragStart = { x: p.x, y: p.y };
  },
  move: (p) => {
    if (framePan) {
      const layer = getState().doc.layers.find((l) => l.id === framePan?.id);
      if (layer?.frame) {
        rerenderVector(layer.id, {
          frame: { ...layer.frame, contentOffsetX: framePan.ox + p.x - framePan.start.x, contentOffsetY: framePan.oy + p.y - framePan.start.y },
        });
      }
      return;
    }
    if (!dragStart) return;
    const r = rectFromPoints(dragStart, p, p.shift, p.alt);
    overlay.frameDraft = { ...r, ellipse: getState().settings.frameShape === 'ellipse' };
    requestViewRender();
  },
  up: (p) => {
    if (framePan) {
      const fp = framePan;
      framePan = null;
      const f = getState().doc.layers.find((l) => l.id === fp.id)?.frame;
      if (f && (f.contentOffsetX !== fp.ox || f.contentOffsetY !== fp.oy)) getState().commit('Sposta contenuto cornice');
      return;
    }
    if (!dragStart) return;
    const s = getState();
    const r = rectFromPoints(dragStart, p, p.shift, p.alt);
    const start = dragStart;
    dragStart = null;
    overlay.frameDraft = null;
    if (r.w < 4 || r.h < 4) {
      requestViewRender();
      return;
    }
    const data = { shape: s.settings.frameShape, w: Math.round(r.w), h: Math.round(r.h), content: null, contentScale: 1, contentOffsetX: 0, contentOffsetY: 0 };
    const ab = artboardAt(start.x, start.y) ?? s.doc.artboards[0];
    insertLayer(createFrameLayer(data, Math.round(r.x), Math.round(r.y), ab), s.activeLayerId, 'Nuova cornice');
    s.toast('info', 'Cornice creata: trascina o importa un’immagine per riempirla (File › Inserisci immagine).');
  },
};

export const vectorHandlers: Partial<Record<ToolId, ToolHandler>> = { pen, text, shape, frame };
