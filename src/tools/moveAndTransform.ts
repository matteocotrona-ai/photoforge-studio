import type { Layer } from '../types/document';
import type { Point, ToolId } from '../types/tools';
import { requestRender, requestViewRender } from '../engine/canvasEngine';
import { cloneCanvas, ctx2d } from '../engine/canvasUtils';
import { rectFromPoints } from '../engine/geometry';
import { selectionForLayer, translateSelection } from '../engine/selection';
import { createArtboard } from '../state/docFactory';
import { guardEditable } from '../state/layerActions';
import { editsMask } from '../state/maskActions';
import { getState, useEditorStore } from '../state/useEditorStore';
import { overlay } from './toolState';
import { layerAt, type ToolHandler } from './toolUtils';
import { targetLayers } from './freeTransform';

/** Sposta (V) e Tavole da disegno (Artboard). La trasformazione libera è in freeTransform.ts. */

export { cancelTransform, commitTransform, flipOrRotateLayer, startTransform, transformHandler } from './freeTransform';

// ---------------- Sposta ----------------
let moveStart: Point | null = null;
let origins: { id: string; x: number; y: number }[] = [];
let floating: { layer: Layer; hole: HTMLCanvasElement; piece: HTMLCanvasElement } | null = null;

const move: ToolHandler = {
  down: (p) => {
    const s = getState();
    if (s.settings.autoSelectLayer || p.ctrl) {
      const hit = layerAt(p);
      if (hit) s.setActiveLayer(hit.id);
    }
    const layers = targetLayers();
    if (!layers.length || layers.some((l) => !guardEditable(l))) return;
    moveStart = { x: p.x, y: p.y };
    const sel = getState().selection;
    const single = layers.length === 1 ? layers[0] : null;
    if (sel && single && single.type === 'raster' && !editsMask(single)) {
      const piece = cloneCanvas(single.canvas);
      const pctx = ctx2d(piece);
      pctx.globalCompositeOperation = 'destination-in';
      pctx.drawImage(selectionForLayer(sel, single), 0, 0);
      const hole = cloneCanvas(single.canvas);
      const hctx = ctx2d(hole);
      hctx.globalCompositeOperation = 'destination-out';
      hctx.drawImage(selectionForLayer(sel, single), 0, 0);
      floating = { layer: single, hole, piece };
      overlay.patchDelta = { x: 0, y: 0 };
    } else {
      origins = layers.map((l) => ({ id: l.id, x: l.x, y: l.y }));
    }
  },
  move: (p) => {
    if (!moveStart) return;
    let dx = p.x - moveStart.x;
    let dy = p.y - moveStart.y;
    if (p.shift) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    dx = Math.round(dx);
    dy = Math.round(dy);
    if (floating) {
      const ctx = ctx2d(floating.layer.canvas);
      ctx.save();
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(floating.hole, 0, 0);
      ctx.restore();
      ctx.drawImage(floating.piece, dx, dy);
      overlay.patchDelta = { x: dx, y: dy };
      requestRender(floating.layer.id);
      return;
    }
    const s = getState();
    s.setLayers((ls) =>
      ls.map((l) => {
        const o = origins.find((q) => q.id === l.id);
        return o ? { ...l, x: o.x + dx, y: o.y + dy } : l;
      }),
    );
  },
  up: () => {
    const s = getState();
    const moved = (l: { id: string; x: number; y: number }) => {
      const cur = s.doc.layers.find((q) => q.id === l.id);
      return !!cur && (cur.x !== l.x || cur.y !== l.y);
    };
    if (floating && overlay.patchDelta && s.selection && (overlay.patchDelta.x || overlay.patchDelta.y)) {
      const d = overlay.patchDelta;
      s.setSelection(translateSelection(s.selection, d.x, d.y));
      s.touchLayer(floating.layer.id);
      requestRender(floating.layer.id);
      s.commit('Sposta selezione');
    } else if (moveStart && origins.some(moved)) {
      s.commit('Sposta');
    }
    floating = null;
    overlay.patchDelta = null;
    moveStart = null;
    origins = [];
  },
};

export function nudge(dx: number, dy: number): void {
  const layers = targetLayers();
  if (!layers.length || layers.some((l) => !guardEditable(l))) return;
  const ids = new Set(layers.map((l) => l.id));
  const s = getState();
  s.setLayers((ls) => ls.map((l) => (ids.has(l.id) ? { ...l, x: l.x + dx, y: l.y + dy } : l)));
  s.commit('Sposta');
}

// ---------------- Tavole da disegno ----------------
let abDrag: { id: string; start: Point; ox: number; oy: number; layers: { id: string; x: number; y: number }[] } | null = null;
let abNew: Point | null = null;

const artboard: ToolHandler = {
  down: (p) => {
    const s = getState();
    const z = s.view.zoom;
    const hit = [...s.doc.artboards]
      .reverse()
      .find((a) => p.x >= a.x && p.x <= a.x + a.width && p.y >= a.y - 22 / z && p.y <= a.y + a.height);
    if (hit) {
      const own = s.doc.layers.filter((l) => l.artboardId === hit.id);
      abDrag = { id: hit.id, start: { x: p.x, y: p.y }, ox: hit.x, oy: hit.y, layers: own.map((l) => ({ id: l.id, x: l.x, y: l.y })) };
      const top = own.at(-1);
      if (top) s.setActiveLayer(top.id);
      useEditorStore.setState({ artboardPick: { id: hit.id, layerId: getState().activeLayerId } });
      return;
    }
    abNew = { x: p.x, y: p.y };
  },
  move: (p) => {
    const s = getState();
    if (abDrag) {
      const d = abDrag;
      const dx = Math.round(p.x - d.start.x);
      const dy = Math.round(p.y - d.start.y);
      useEditorStore.setState({
        doc: {
          ...s.doc,
          artboards: s.doc.artboards.map((a) => (a.id === d.id ? { ...a, x: d.ox + dx, y: d.oy + dy } : a)),
          layers: s.doc.layers.map((l) => {
            const o = d.layers.find((q) => q.id === l.id);
            return o ? { ...l, x: o.x + dx, y: o.y + dy } : l;
          }),
        },
        selection: null,
      });
      return;
    }
    if (abNew) {
      overlay.artboardDraft = rectFromPoints(abNew, p, p.shift);
      requestViewRender();
    }
  },
  up: (p) => {
    const s = getState();
    if (abDrag) {
      const d = abDrag;
      abDrag = null;
      const ab = s.doc.artboards.find((a) => a.id === d.id);
      if (ab && (ab.x !== d.ox || ab.y !== d.oy)) s.commit('Sposta tavola da disegno');
      return;
    }
    if (!abNew) return;
    const r = rectFromPoints(abNew, p, p.shift);
    abNew = null;
    overlay.artboardDraft = null;
    if (r.w < 16 || r.h < 16) {
      requestViewRender();
      return;
    }
    const ab = createArtboard(`Tavola ${s.doc.artboards.length + 1}`, Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h), '#ffffff');
    s.patchDoc({ artboards: [...s.doc.artboards, ab] });
    useEditorStore.setState({ selection: null, artboardPick: { id: ab.id, layerId: getState().activeLayerId } });
    s.commit('Nuova tavola da disegno');
    s.toast('success', `${ab.name} creata (${ab.width}×${ab.height}).`);
  },
};

export const moveHandlers: Partial<Record<ToolId, ToolHandler>> = { move, artboard };
