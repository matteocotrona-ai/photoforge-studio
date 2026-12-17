import type { Layer } from '../types/document';
import type { Point, ToolId } from '../types/tools';
import { StrokePath, StrokeSession } from '../engine/brushEngine';
import { requestViewRender } from '../engine/canvasEngine';
import { ctx2d } from '../engine/canvasUtils';
import { contentAwareFill } from '../engine/contentAwareFill';
import { unchangedLayer } from '../engine/engineActions';
import { blurDab, burnFn, dodgeFn, healBlend, pixelDab, spongeFn } from '../engine/retouchEngine';
import { buildSelection, polygonMask, selectionAlphaAt, selectionForLayer, selectionMaskArray } from '../engine/selection';
import { guardPaintable, guardPixels } from '../state/layerActions';
import { getState } from '../state/useEditorStore';
import { overlay } from './toolState';
import { finishEdit, liveUpdate, paintTarget, toLocal, type ToolHandler, type ToolPointer } from './toolUtils';

/** Pennello correttivo / Cerotto (J), Timbro clone (S), Sfoca (R), Scherma / Brucia / Spugna (O). */

let layer: Layer | null = null;
let path: StrokePath | null = null;
let session: StrokeSession | null = null;
let selLocal: HTMLCanvasElement | null = null;

function setSource(p: ToolPointer): void {
  overlay.cloneSource = { x: p.x, y: p.y };
  overlay.cloneOffset = null;
  getState().toast('info', `Punto sorgente impostato a ${Math.round(p.x)}, ${Math.round(p.y)}.`);
  requestViewRender();
}

/** Timbro clone e pennello correttivo condividono la sessione di clonazione. */
function cloneTool(heal: boolean): ToolHandler {
  return {
    down: (p) => {
      if (p.alt) return setSource(p);
      layer = guardPixels();
      if (!layer) return;
      const s = getState();
      const st = s.settings;
      if (!overlay.cloneSource && !heal) {
        s.toast('warning', 'Alt+clic per definire il punto sorgente del Timbro clone.');
        layer = null;
        return;
      }
      if (overlay.cloneSource && (!overlay.cloneOffset || !st.cloneAligned)) {
        overlay.cloneOffset = { x: overlay.cloneSource.x - p.x, y: overlay.cloneSource.y - p.y };
      }
      const off = overlay.cloneOffset ?? { x: 0, y: 0 };
      session = new StrokeSession({
        layer,
        target: layer.canvas,
        mode: overlay.cloneSource ? 'clone' : 'paint',
        opacity: heal ? 1 : st.opacity,
        selection: s.selection,
        useBaseAsSource: true,
        sourceOffset: { x: -off.x, y: -off.y },
      });
      path = new StrokePath(Math.max(1, st.brushSize * 0.1), st.smoothing * 0.5);
      stampClone(path.add(toLocal(layer, p)), heal);
    },
    move: (p) => {
      overlay.brushPos = { x: p.x, y: p.y };
      if (layer && path) stampClone(path.add(toLocal(layer, p)), heal);
    },
    up: () => {
      if (!layer || !session) return;
      const s = getState();
      if (heal) {
        const buf = ctx2d(session.buffer).getImageData(0, 0, session.buffer.width, session.buffer.height).data;
        const mask = new Uint8Array(session.buffer.width * session.buffer.height);
        const selM = s.selection ? selectionMaskArray(s.selection, layer) : null;
        for (let i = 0; i < mask.length; i++) mask[i] = selM ? Math.min(buf[i * 4 + 3], selM[i]) : buf[i * 4 + 3];
        const l = layer;
        const sess = session;
        if (overlay.cloneSource && overlay.cloneOffset) {
          healBlend(l.canvas, sess.base, sess.base, overlay.cloneOffset, mask, s.settings.opacity);
          finishEdit(l, 'Pennello correttivo');
        } else {
          // correttivo al volo (spot healing): ricostruzione content-aware dell'area dipinta
          const ctx = ctx2d(l.canvas);
          ctx.drawImage(sess.base, 0, 0);
          const img = ctx.getImageData(0, 0, l.canvas.width, l.canvas.height);
          const hole = new Uint8Array(mask.length);
          for (let i = 0; i < mask.length; i++) hole[i] = mask[i] > 20 ? 1 : 0;
          const version = s.doc.layers.find((q) => q.id === l.id)?.version;
          s.setBusy('Pennello correttivo al volo…');
          void contentAwareFill(img, hole, { patchSize: 5 })
            .then((res) => {
              if (!unchangedLayer(l.id, l.canvas, version)) return;
              const d = img.data;
              for (let i = 0; i < mask.length; i++) {
                const m = (mask[i] / 255) * s.settings.opacity;
                if (m <= 0) continue;
                for (let c = 0; c < 4; c++) d[i * 4 + c] = d[i * 4 + c] + (res.data[i * 4 + c] - d[i * 4 + c]) * m;
              }
              ctx.putImageData(img, 0, 0);
              finishEdit(l, 'Pennello correttivo al volo');
            })
            .catch((e: unknown) => getState().toast('error', `Pennello correttivo al volo non riuscito: ${e instanceof Error ? e.message : String(e)}. Riprova con un pennello più piccolo.`))
            .finally(() => getState().setBusy(null));
        }
      } else finishEdit(layer, 'Timbro clone');
      layer = null;
      session = null;
      path = null;
    },
    hover: (p) => {
      overlay.brushPos = { x: p.x, y: p.y };
      requestViewRender();
    },
  };
}

function stampClone(pts: Point[], heal: boolean): void {
  if (!session || !layer) return;
  const st = getState().settings;
  for (const q of pts) session.dab(q.x, q.y, st.brushSize, heal ? Math.min(st.hardness, 0.6) : st.hardness, '#ffffff', heal ? 1 : st.flow);
  if (pts.length) {
    session.composite();
    liveUpdate(layer);
  }
}

/** Strumenti "a dab" che modificano direttamente i pixel (sfoca, scherma, brucia, spugna). */
function dabTool(label: string, apply: (target: HTMLCanvasElement, q: Point) => void, worksOnMask = false): ToolHandler {
  return {
    down: (p) => {
      layer = worksOnMask ? guardPaintable() : guardPixels();
      if (!layer) return;
      const s = getState();
      selLocal = s.selection ? selectionForLayer(s.selection, layer) : null;
      path = new StrokePath(Math.max(1, s.settings.brushSize * 0.2), s.settings.smoothing * 0.5);
      for (const q of path.add(toLocal(layer, p))) apply(paintTarget(layer), q);
      liveUpdate(layer);
    },
    move: (p) => {
      overlay.brushPos = { x: p.x, y: p.y };
      if (!layer || !path) return;
      for (const q of path.add(toLocal(layer, p))) apply(paintTarget(layer), q);
      liveUpdate(layer);
    },
    up: () => {
      if (layer) finishEdit(layer, label);
      layer = null;
      path = null;
      selLocal = null;
    },
  };
}

const st = () => getState().settings;

/** Cerotto: trascina la selezione verso l'area sorgente; senza selezione disegna il contorno. */
let patchStart: Point | null = null;
let patchLasso: Point[] = [];
const patch: ToolHandler = {
  down: (p) => {
    const s = getState();
    if (s.selection && selectionAlphaAt(s.selection, p.x, p.y) > 0) {
      layer = guardPixels();
      if (!layer) return;
      patchStart = { x: p.x, y: p.y };
      overlay.patchDelta = { x: 0, y: 0 };
    } else {
      patchLasso = [{ x: p.x, y: p.y }];
      overlay.lassoPts = patchLasso;
    }
    requestViewRender();
  },
  move: (p) => {
    if (patchStart) overlay.patchDelta = { x: p.x - patchStart.x, y: p.y - patchStart.y };
    else if (patchLasso.length) patchLasso.push({ x: p.x, y: p.y });
    requestViewRender();
  },
  up: () => {
    const s = getState();
    if (patchStart && layer && overlay.patchDelta && s.selection) {
      const delta = overlay.patchDelta;
      const mask = selectionMaskArray(s.selection, layer);
      const base = document.createElement('canvas');
      base.width = layer.canvas.width;
      base.height = layer.canvas.height;
      ctx2d(base).drawImage(layer.canvas, 0, 0);
      healBlend(layer.canvas, base, base, { x: Math.round(delta.x), y: Math.round(delta.y) }, mask, 1);
      finishEdit(layer, 'Cerotto');
    } else if (patchLasso.length > 2) {
      const sel = polygonMask(s.doc, patchLasso);
      s.setSelection(buildSelection(sel.canvas, sel.x, sel.y));
    }
    patchStart = null;
    patchLasso = [];
    overlay.lassoPts = [];
    overlay.patchDelta = null;
    layer = null;
    requestViewRender();
  },
};

export const retouchHandlers: Partial<Record<ToolId, ToolHandler>> = {
  'clone-stamp': cloneTool(false),
  healing: cloneTool(true),
  patch,
  'blur-tool': dabTool('Sfoca', (t, q) => blurDab(t, q.x, q.y, st().brushSize, st().hardness, st().strength, selLocal), true),
  dodge: dabTool('Scherma', (t, q) => pixelDab(t, q.x, q.y, st().brushSize, st().hardness, 1, selLocal, dodgeFn(st().exposure, st().toneRange))),
  burn: dabTool('Brucia', (t, q) => pixelDab(t, q.x, q.y, st().brushSize, st().hardness, 1, selLocal, burnFn(st().exposure, st().toneRange))),
  sponge: dabTool('Spugna', (t, q) =>
    pixelDab(t, q.x, q.y, st().brushSize, st().hardness, st().strength, selLocal, spongeFn(st().spongeMode === 'saturate')),
  ),
};
