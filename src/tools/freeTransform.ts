import type { Layer } from '../types/document';
import type { Point, TransformBox } from '../types/tools';
import { requestRender } from '../engine/canvasEngine';
import { createCanvas, ctx2d } from '../engine/canvasUtils';
import { transformMatrix } from '../engine/compositing';
import { handlePositions, rotatedBounds, rotatePoint, snapAngle, type HandleId } from '../engine/geometry';
import { renderLayerContent } from '../engine/layerRender';
import { resampleMask } from '../engine/maskUtils';
import { guardEditable } from '../state/layerActions';
import { rasterizeLayer } from '../state/mergeActions';
import { getState, useEditorStore } from '../state/useEditorStore';
import type { ToolHandler } from './toolUtils';

/** Trasformazione libera (Ctrl+T) e rotazione/riflessione del livello. */

/** Livelli interessati: il gruppo attivo oppure il livello attivo. */
export function targetLayers(): Layer[] {
  const s = getState();
  if (s.activeGroupId) return s.doc.layers.filter((l) => l.groupId === s.activeGroupId);
  const l = s.activeLayer();
  return l ? [l] : [];
}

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
    s.toast('warning', 'Rifletti funziona solo sui livelli raster: rasterizza il livello e riprova.', { label: 'Rasterizza', run: () => rasterizeLayer(l.id) });
    return;
  }
  const canvas = flipOne(l.canvas);
  const cx = l.x + l.canvas.width / 2;
  const cy = l.y + l.canvas.height / 2;
  s.updateLayer(l.id, { canvas, mask: l.mask ? flipOne(l.mask) : null, x: Math.round(cx - canvas.width / 2), y: Math.round(cy - canvas.height / 2) });
  requestRender(l.id);
  s.commit(op.startsWith('flip') ? 'Rifletti livello' : 'Ruota livello');
}
