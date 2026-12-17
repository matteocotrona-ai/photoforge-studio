import type { Layer } from '../types/document';
import type { Point, ToolId, TransformBox } from '../types/tools';
import { requestRender, requestViewRender } from '../engine/canvasEngine';
import { cloneCanvas, createCanvas, ctx2d } from '../engine/canvasUtils';
import { transformMatrix } from '../engine/compositing';
import { handlePositions, rectFromPoints, rotatedBounds, rotatePoint, snapAngle, type HandleId } from '../engine/geometry';
import { renderLayerContent } from '../engine/layerRender';
import { resampleMask } from '../engine/maskUtils';
import { selectionForLayer, translateSelection } from '../engine/selection';
import { createArtboard } from '../state/docFactory';
import { guardEditable } from '../state/layerActions';
import { rasterizeLayer } from '../state/mergeActions';
import { editsMask } from '../state/maskActions';
import { getState, useEditorStore } from '../state/useEditorStore';
import { overlay } from './toolState';
import { layerAt, type ToolHandler } from './toolUtils';

/** Sposta (V), Tavole da disegno (Artboard) e Trasformazione libera (Ctrl+T). */

function targetLayers(): Layer[] {
  const s = getState();
  if (s.activeGroupId) return s.doc.layers.filter((l) => l.groupId === s.activeGroupId);
  const l = s.activeLayer();
  return l ? [l] : [];
}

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
    useEditorStore.setState({ selection: null });
    s.commit('Nuova tavola da disegno');
    s.toast('success', `${ab.name} creata (${ab.width}×${ab.height}).`);
  },
};

// ---------------- Trasformazione libera ----------------
export function startTransform(): void {
  const s = getState();
  const layers = targetLayers();
  if (!layers.length) {
    s.toast('warning', 'Nessun livello da trasformare.');
    return;
  }
  if (layers.some((l) => !guardEditable(l))) return;
  let orig: TransformBox['orig'];
  if (layers.length === 1) {
    const l = layers[0];
    orig = { x: l.x, y: l.y, w: l.canvas.width, h: l.canvas.height, rotation: l.rotation };
  } else {
    const bs = layers.map((l) => rotatedBounds({ x: l.x, y: l.y, w: l.canvas.width, h: l.canvas.height, rotation: l.rotation }));
    const x = Math.min(...bs.map((b) => b.x));
    const y = Math.min(...bs.map((b) => b.y));
    orig = { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y, rotation: 0 };
  }
  useEditorStore.setState({ transform: { layerIds: layers.map((l) => l.id), orig, cur: { ...orig } } });
}

export function cancelTransform(): void {
  useEditorStore.setState({ transform: null });
}

/** Applica la trasformazione: raster ricampionati, vettoriali/smart rigenerati in modo non distruttivo. */
export function commitTransform(): void {
  const s = getState();
  const t = s.transform;
  if (!t) return;
  const M = transformMatrix(t);
  const sx = t.orig.w ? t.cur.w / t.orig.w : 1;
  const sy = t.orig.h ? t.cur.h / t.orig.h : 1;
  const dRot = t.cur.rotation - t.orig.rotation;
  const layers = s.doc.layers.map((l) => {
    if (!t.layerIds.includes(l.id)) return l;
    const w = l.canvas.width;
    const h = l.canvas.height;
    const c = M.transformPoint(new DOMPoint(l.x + w / 2, l.y + h / 2));
    if (l.type === 'raster') {
      const corners = [
        [-w / 2, -h / 2],
        [w / 2, -h / 2],
        [w / 2, h / 2],
        [-w / 2, h / 2],
      ].map(([px, py]) => {
        const r = rotatePoint({ x: px, y: py }, { x: 0, y: 0 }, l.rotation);
        return M.transformPoint(new DOMPoint(l.x + w / 2 + r.x, l.y + h / 2 + r.y));
      });
      const bx = Math.floor(Math.min(...corners.map((q) => q.x)));
      const by = Math.floor(Math.min(...corners.map((q) => q.y)));
      const bw = Math.ceil(Math.max(...corners.map((q) => q.x))) - bx;
      const bh = Math.ceil(Math.max(...corners.map((q) => q.y))) - by;
      const draw = (src: HTMLCanvasElement) => {
        const out = createCanvas(Math.max(1, bw), Math.max(1, bh));
        const ctx = ctx2d(out);
        ctx.imageSmoothingQuality = 'high';
        ctx.translate(-bx, -by);
        ctx.transform(M.a, M.b, M.c, M.d, M.e, M.f);
        ctx.translate(l.x + w / 2, l.y + h / 2);
        ctx.rotate(l.rotation);
        ctx.drawImage(src, -w / 2, -h / 2);
        return out;
      };
      return { ...l, canvas: draw(l.canvas), mask: l.mask ? draw(l.mask) : null, x: bx, y: by, rotation: 0 };
    }
    const k = Math.sqrt(Math.abs(sx * sy));
    const next: Layer = { ...l, rotation: l.rotation + dRot };
    if (l.text) next.text = { ...l.text, fontSize: Math.max(1, Math.round(l.text.fontSize * k * 10) / 10) };
    if (l.shape) next.shape = { ...l.shape, w: Math.max(1, Math.round(l.shape.w * sx)), h: Math.max(1, Math.round(l.shape.h * sy)) };
    if (l.smart) next.smart = { ...l.smart, w: Math.max(1, Math.round(l.smart.w * sx)), h: Math.max(1, Math.round(l.smart.h * sy)) };
    if (l.frame) next.frame = { ...l.frame, w: Math.max(1, Math.round(l.frame.w * sx)), h: Math.max(1, Math.round(l.frame.h * sy)) };
    next.canvas = renderLayerContent(next);
    next.mask = l.mask ? resampleMask(l.mask, next.canvas.width, next.canvas.height) : null;
    next.x = Math.round(c.x - next.canvas.width / 2);
    next.y = Math.round(c.y - next.canvas.height / 2);
    return next;
  });
  useEditorStore.setState({ transform: null, doc: { ...s.doc, layers } });
  for (const id of t.layerIds) getState().touchLayer(id);
  requestRender();
  getState().commit('Trasformazione libera');
}

type TDrag =
  | { kind: 'move'; start: Point; cur: TransformBox['cur'] }
  | { kind: 'rotate'; start: Point; cur: TransformBox['cur'] }
  | { kind: 'scale'; id: HandleId; cur: TransformBox['cur'] }
  | null;
let tDrag: TDrag = null;

export const transformHandler: ToolHandler = {
  down: (p) => {
    const t = getState().transform;
    if (!t) return;
    const z = getState().view.zoom;
    const cur = { ...t.cur };
    const h = handlePositions(cur).find((hp) => Math.hypot(hp.p.x - p.x, hp.p.y - p.y) * z < 9);
    if (h) {
      tDrag = { kind: 'scale', id: h.id, cur };
      return;
    }
    const c = { x: cur.x + cur.w / 2, y: cur.y + cur.h / 2 };
    const local = rotatePoint(p, c, -cur.rotation);
    const inside = local.x >= cur.x && local.x <= cur.x + cur.w && local.y >= cur.y && local.y <= cur.y + cur.h;
    tDrag = inside ? { kind: 'move', start: { x: p.x, y: p.y }, cur } : { kind: 'rotate', start: { x: p.x, y: p.y }, cur };
  },
  move: (p) => {
    const t = getState().transform;
    if (!t || !tDrag) return;
    const o = tDrag.cur;
    const c = { x: o.x + o.w / 2, y: o.y + o.h / 2 };
    let cur = { ...o };
    if (tDrag.kind === 'move') {
      cur.x = o.x + p.x - tDrag.start.x;
      cur.y = o.y + p.y - tDrag.start.y;
    } else if (tDrag.kind === 'rotate') {
      const a0 = Math.atan2(tDrag.start.y - c.y, tDrag.start.x - c.x);
      const a1 = Math.atan2(p.y - c.y, p.x - c.x);
      cur.rotation = o.rotation + a1 - a0;
      if (p.shift) cur.rotation = snapAngle(cur.rotation, 15);
    } else {
      const l = rotatePoint(p, c, -o.rotation);
      let x0 = o.x;
      let y0 = o.y;
      let x1 = o.x + o.w;
      let y1 = o.y + o.h;
      const id = tDrag.id;
      if (id.includes('w')) x0 = Math.min(l.x, x1 - 1);
      if (id.includes('e')) x1 = Math.max(l.x, x0 + 1);
      if (id.includes('n')) y0 = Math.min(l.y, y1 - 1);
      if (id.includes('s')) y1 = Math.max(l.y, y0 + 1);
      if (p.shift) {
        const ratio = o.w / o.h;
        if (id.length === 2) {
          const nw = x1 - x0;
          const nh = nw / ratio;
          if (id.includes('n')) y0 = y1 - nh;
          else y1 = y0 + nh;
        } else if (id === 'e' || id === 'w') {
          const nh = (x1 - x0) / ratio;
          y0 = o.y + o.h / 2 - nh / 2;
          y1 = y0 + nh;
        } else {
          const nw = (y1 - y0) * ratio;
          x0 = o.x + o.w / 2 - nw / 2;
          x1 = x0 + nw;
        }
      }
      if (p.alt) {
        const hw = Math.max(Math.abs(x1 - c.x), Math.abs(x0 - c.x));
        const hh = Math.max(Math.abs(y1 - c.y), Math.abs(y0 - c.y));
        if (id.includes('e') || id.includes('w')) {
          x0 = c.x - hw;
          x1 = c.x + hw;
        }
        if (id.includes('n') || id.includes('s')) {
          y0 = c.y - hh;
          y1 = c.y + hh;
        }
      }
      const lc = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
      const nc = rotatePoint(lc, c, o.rotation);
      cur = { x: nc.x - (x1 - x0) / 2, y: nc.y - (y1 - y0) / 2, w: x1 - x0, h: y1 - y0, rotation: o.rotation };
    }
    useEditorStore.setState({ transform: { ...t, cur } });
  },
  up: () => {
    tDrag = null;
  },
  dblclick: () => commitTransform(),
  enter: () => {
    commitTransform();
    return true;
  },
  cancel: () => {
    cancelTransform();
    return true;
  },
};

/** Rifletti o ruota il livello attivo (raster: pixel; altri: rotazione non distruttiva). */
export function flipOrRotateLayer(op: 'flip-h' | 'flip-v' | 'rot-90' | 'rot-180'): void {
  const s = getState();
  const l = s.activeLayer();
  if (!l || !guardEditable(l)) return;
  if (l.type !== 'raster' && op.startsWith('rot')) {
    s.updateLayer(l.id, { rotation: l.rotation + (op === 'rot-90' ? Math.PI / 2 : Math.PI) });
    s.commit('Ruota livello');
    return;
  }
  const flipOne = (src: HTMLCanvasElement) => {
    const rot90 = op === 'rot-90';
    const out = createCanvas(rot90 ? src.height : src.width, rot90 ? src.width : src.height);
    const ctx = ctx2d(out);
    ctx.translate(out.width / 2, out.height / 2);
    if (op === 'flip-h') ctx.scale(-1, 1);
    if (op === 'flip-v') ctx.scale(1, -1);
    if (op === 'rot-90') ctx.rotate(Math.PI / 2);
    if (op === 'rot-180') ctx.rotate(Math.PI);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    return out;
  };
  if (l.type !== 'raster') {
    s.toast('warning', 'Rifletti richiede un livello raster.', { label: 'Rasterizza', run: () => rasterizeLayer(l.id) });
    return;
  }
  const canvas = flipOne(l.canvas);
  const cx = l.x + l.canvas.width / 2;
  const cy = l.y + l.canvas.height / 2;
  s.updateLayer(l.id, { canvas, mask: l.mask ? flipOne(l.mask) : null, x: Math.round(cx - canvas.width / 2), y: Math.round(cy - canvas.height / 2) });
  requestRender(l.id);
  s.commit(op.startsWith('flip') ? 'Rifletti livello' : 'Ruota livello');
}

export const moveHandlers: Partial<Record<ToolId, ToolHandler>> = { move, artboard };
