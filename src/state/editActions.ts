import type { Layer } from '../types/document';
import { requestRender } from '../engine/canvasEngine';
import { cloneCanvas, contentBounds, createCanvas, ctx2d } from '../engine/canvasUtils';
import { flattenPath, pathToPath2D } from '../engine/geometry';
import { getTip } from '../engine/brushEngine';
import { bakeRotation } from '../engine/layerRender';
import {
  buildSelection,
  clipToSelection,
  featherSelection,
  invertSelection,
  polygonMask,
  selectAll,
  selectionForLayer,
  shapeMask,
} from '../engine/selection';
import { createRasterLayer } from './docFactory';
import { activeArtboard, guardPaintable, insertLayer } from './layerActions';
import { editsMask, inkFor } from './maskActions';
import { getState, useEditorStore } from './useEditorStore';

/** Menu Modifica / Selezione / Tracciato: appunti, cancella, riempi, selezioni, conversioni tracciati. */

export function doSelectAll(): void {
  const s = getState();
  s.setSelection(selectAll(s.doc));
  s.commit('Seleziona tutto');
}

export function doDeselect(): void {
  const s = getState();
  if (!s.selection) return;
  s.setSelection(null);
  s.commit('Deseleziona');
}

export function doInvertSelection(): void {
  const s = getState();
  s.setSelection(invertSelection(s.doc, s.selection));
  s.commit('Inverti selezione');
}

export function doFeather(radius: number): void {
  const s = getState();
  if (!s.selection) {
    s.toast('info', 'Nessuna selezione attiva da sfumare.');
    return;
  }
  s.setSelection(featherSelection(s.selection, radius));
  s.commit(`Sfuma selezione ${radius}px`);
}

/** Selezione dalla trasparenza del livello attivo (Ctrl+clic sulla miniatura). */
export function selectionFromLayer(id: string): void {
  const s = getState();
  const l = s.doc.layers.find((q) => q.id === id);
  if (!l) return;
  const m = shapeMask(s.doc, (ctx) => {
    ctx.save();
    ctx.translate(l.x + l.canvas.width / 2, l.y + l.canvas.height / 2);
    ctx.rotate(l.rotation);
    ctx.drawImage(l.canvas, -l.canvas.width / 2, -l.canvas.height / 2);
    ctx.restore();
  });
  s.setSelection(buildSelection(m.canvas, m.x, m.y));
  s.commit('Carica selezione');
}

function selectedPixels(): { canvas: HTMLCanvasElement; x: number; y: number } | null {
  const s = getState();
  const active = s.activeLayer();
  if (!active) return null;
  // i pixel si copiano come appaiono: un livello ruotato viene prima "cotto"
  const baked = bakeRotation(active);
  const l = { ...active, canvas: baked.canvas, x: baked.x, y: baked.y, rotation: 0 };
  const piece = cloneCanvas(l.canvas);
  if (s.selection) clipToSelection(piece, s.selection, l);
  const b = contentBounds(piece);
  if (!b) return null;
  const out = createCanvas(b.w, b.h);
  ctx2d(out).drawImage(piece, -b.x, -b.y);
  return { canvas: out, x: l.x + b.x, y: l.y + b.y };
}

export function doCopy(): void {
  const s = getState();
  const px = selectedPixels();
  if (!px) {
    s.toast('info', 'Nulla da copiare nell’area selezionata.');
    return;
  }
  useEditorStore.setState({ clipboard: px, clipboardAt: Date.now() });
  px.canvas.toBlob((b) => {
    if (b && navigator.clipboard && 'write' in navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]).catch(() => undefined);
    }
  });
  s.toast('success', 'Copiato negli appunti.');
}

export function doDeleteSelection(label = 'Cancella'): void {
  const s = getState();
  const l = guardPaintable();
  if (!l) return;
  const ctx = ctx2d(targetOf(l));
  if (s.selection) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(selectionForLayer(s.selection, l), 0, 0);
    ctx.restore();
  } else {
    s.toast('info', 'Nessuna selezione: seleziona un’area da cancellare (Ctrl+A per tutto).');
    return;
  }
  s.touchLayer(l.id);
  requestRender(l.id);
  s.commit(label);
}

export function doCut(): void {
  if (!guardPaintable()) return;
  doCopy();
  doDeleteSelection('Taglia');
}

export function doPaste(): void {
  const s = getState();
  const clip = s.clipboard;
  if (!clip) {
    s.toast('info', 'Appunti vuoti: copia prima un’area (Ctrl+C) o incolla un’immagine dal sistema.');
    return;
  }
  const ab = activeArtboard();
  const layer = createRasterLayer('Livello incollato', ab, clip.canvas.width, clip.canvas.height);
  ctx2d(layer.canvas).drawImage(clip.canvas, 0, 0);
  layer.x = clip.x;
  layer.y = clip.y;
  insertLayer(layer, s.activeLayerId, 'Incolla');
}

/** Bersaglio delle modifiche: la maschera se in modifica maschera, altrimenti i pixel. */
function targetOf(l: Layer): HTMLCanvasElement {
  return editsMask(l) ? (l.mask as HTMLCanvasElement) : l.canvas;
}

/** Riempie la selezione (o tutto il livello) con il colore di primo piano. */
export function doFill(useBackground = false): void {
  const s = getState();
  const l = guardPaintable();
  if (!l) return;
  const target = targetOf(l);
  const ink = inkFor(l, useBackground ? s.bg : s.fg);
  const tmp = createCanvas(target.width, target.height);
  const tctx = ctx2d(tmp);
  tctx.fillStyle = ink.color;
  tctx.fillRect(0, 0, tmp.width, tmp.height);
  clipToSelection(tmp, s.selection, l);
  const ctx = ctx2d(target);
  ctx.save();
  ctx.globalCompositeOperation = ink.gco;
  ctx.globalAlpha = ink.alpha;
  ctx.drawImage(tmp, 0, 0);
  ctx.restore();
  s.touchLayer(l.id);
  requestRender(l.id);
  s.commit('Riempi');
}

export function doStrokeSelection(width: number): void {
  const s = getState();
  const l = guardPaintable();
  if (!l || !s.selection) {
    if (!s.selection) s.toast('info', 'Nessuna selezione da tracciare: crea prima una selezione.');
    return;
  }
  const ink = inkFor(l, s.fg);
  const ctx = ctx2d(targetOf(l));
  ctx.save();
  ctx.translate(-l.x, -l.y);
  ctx.globalCompositeOperation = ink.gco;
  ctx.globalAlpha = ink.alpha;
  ctx.strokeStyle = ink.color;
  ctx.lineWidth = width;
  ctx.stroke(s.selection.edges);
  ctx.restore();
  s.touchLayer(l.id);
  requestRender(l.id);
  s.commit('Traccia selezione');
}

// ---------------- Tracciati ----------------
export function pathToSelection(id: string): void {
  const s = getState();
  const path = s.doc.paths.find((p) => p.id === id);
  if (!path || path.points.length < 2) {
    s.toast('warning', 'Il tracciato deve avere almeno due punti di ancoraggio.');
    return;
  }
  const m = polygonMask(s.doc, flattenPath({ ...path, closed: true }));
  s.setSelection(buildSelection(m.canvas, m.x, m.y));
  s.commit('Carica tracciato come selezione');
}

export function fillPath(id: string): void {
  const s = getState();
  const path = s.doc.paths.find((p) => p.id === id);
  const l = guardPaintable();
  if (!path || !l) return;
  const ink = inkFor(l, s.fg);
  const ctx = ctx2d(targetOf(l));
  ctx.save();
  ctx.translate(-l.x, -l.y);
  ctx.globalCompositeOperation = ink.gco;
  ctx.fillStyle = ink.color;
  ctx.globalAlpha = s.settings.opacity * ink.alpha;
  ctx.fill(pathToPath2D({ ...path, closed: true }));
  ctx.restore();
  s.touchLayer(l.id);
  requestRender(l.id);
  s.commit('Riempi tracciato');
}

/** Traccia il tracciato con la punta del pennello corrente (dimensione, durezza, colore). */
export function strokePath(id: string): void {
  const s = getState();
  const path = s.doc.paths.find((p) => p.id === id);
  const l = guardPaintable();
  if (!path || !l) return;
  const pts = flattenPath(path, 48);
  const ink = inkFor(l, s.fg);
  const tip = getTip(s.settings.brushSize, s.settings.hardness, ink.color);
  const ctx = ctx2d(targetOf(l));
  const spacing = Math.max(1, s.settings.brushSize * 0.1);
  ctx.save();
  ctx.globalCompositeOperation = ink.gco;
  ctx.globalAlpha = s.settings.flow * s.settings.opacity * ink.alpha;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    let t = acc ? spacing - acc : 0;
    while (t <= d) {
      const x = a.x + ((b.x - a.x) * t) / (d || 1) - l.x;
      const y = a.y + ((b.y - a.y) * t) / (d || 1) - l.y;
      ctx.drawImage(tip, x - tip.width / 2, y - tip.height / 2);
      t += spacing;
    }
    acc = (acc + d) % spacing;
  }
  ctx.restore();
  s.touchLayer(l.id);
  requestRender(l.id);
  s.commit('Traccia tracciato');
}

export function deletePath(id: string): void {
  const s = getState();
  s.patchDoc({ paths: s.doc.paths.filter((p) => p.id !== id) });
  if (s.activePathId === id) useEditorStore.setState({ activePathId: null });
  s.commit('Elimina tracciato');
}
