import { getState, useEditorStore } from '../state/useEditorStore';
import { createCanvas, ctx2d } from './canvasUtils';
import { proofCanvas } from './colorManagement';
import { compositeWorld, invalidateLayerCache, pruneRenderCache } from './compositing';
import { drawOverlays } from './overlayRenderer';
import { worldBounds } from './selection';

/**
 * Pipeline di rendering: compositing mondo su buffer offscreen (solo con dirty flag),
 * poi disegno della vista (zoom/pan, scacchiera, griglia, overlay) con requestAnimationFrame.
 */

let dirty = true;
let viewDirty = true;
let composite: HTMLCanvasElement = createCanvas(1, 1);
let displayed: HTMLCanvasElement = composite;
let checker: CanvasPattern | null = null;
let lastAnts = 0;

export function requestRender(layerId?: string): void {
  if (layerId) invalidateLayerCache(layerId);
  dirty = true;
  viewDirty = true;
}

export function requestViewRender(): void {
  viewDirty = true;
}

function recomposite(): void {
  const s = getState();
  const hidden = s.textEditing ? new Set([s.textEditing.layerId]) : undefined;
  composite = compositeWorld(s.doc, { transform: s.transform, hidden }, composite);
  displayed = s.doc.softProof ? proofCanvas(composite) : composite;
  pruneRenderCache(new Set(s.doc.layers.map((l) => l.id)));
  dirty = false;
}

/** Composito mondo aggiornato (senza soft-proof), per campionamento colori e selezioni. */
export function getComposite(): HTMLCanvasElement {
  if (dirty) recomposite();
  return composite;
}

export function getCompositeImageData(): ImageData {
  const c = getComposite();
  return ctx2d(c).getImageData(0, 0, c.width, c.height);
}

function getChecker(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (checker) return checker;
  const c = createCanvas(16, 16);
  const cc = ctx2d(c);
  cc.fillStyle = '#ffffff';
  cc.fillRect(0, 0, 16, 16);
  cc.fillStyle = '#cccccc';
  cc.fillRect(0, 0, 8, 8);
  cc.fillRect(8, 8, 8, 8);
  checker = ctx.createPattern(c, 'repeat');
  return checker;
}

function drawView(canvas: HTMLCanvasElement, time: number): void {
  const s = getState();
  const dpr = window.devicePixelRatio || 1;
  const cw = canvas.clientWidth;
  const ch = canvas.clientHeight;
  if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#181818';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const { zoom, panX, panY } = s.view;
  const pattern = getChecker(ctx);

  for (const ab of s.doc.artboards) {
    // ombra della tavola
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(ab.x * zoom + panX + 3, ab.y * zoom + panY + 3, ab.width * zoom, ab.height * zoom);
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * panX, dpr * panY);
    if (pattern) {
      pattern.setTransform(new DOMMatrix().scale(1 / zoom));
      ctx.fillStyle = pattern;
      ctx.fillRect(ab.x, ab.y, ab.width, ab.height);
    }
  }
  const b = worldBounds(s.doc);
  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * panX, dpr * panY);
  ctx.imageSmoothingEnabled = zoom < 2;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(displayed, b.x, b.y);

  if (s.showGrid) {
    const step = s.gridSize;
    ctx.lineWidth = 1 / zoom;
    ctx.strokeStyle = 'rgba(13,153,255,0.25)';
    ctx.beginPath();
    for (const ab of s.doc.artboards) {
      for (let x = ab.x; x <= ab.x + ab.width; x += step) {
        ctx.moveTo(x, ab.y);
        ctx.lineTo(x, ab.y + ab.height);
      }
      for (let y = ab.y; y <= ab.y + ab.height; y += step) {
        ctx.moveTo(ab.x, y);
        ctx.lineTo(ab.x + ab.width, y);
      }
    }
    ctx.stroke();
  }
  if (zoom >= 8) {
    // griglia pixel a zoom elevato
    ctx.lineWidth = 1 / zoom;
    ctx.strokeStyle = 'rgba(128,128,128,0.25)';
    ctx.beginPath();
    const x0 = Math.floor(-panX / zoom);
    const y0 = Math.floor(-panY / zoom);
    const x1 = x0 + Math.ceil(cw / zoom) + 1;
    const y1 = y0 + Math.ceil(ch / zoom) + 1;
    for (let x = x0; x <= x1; x++) {
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y1);
    }
    for (let y = y0; y <= y1; y++) {
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
    }
    ctx.stroke();
  }
  drawOverlays(ctx, s, dpr, time);
}

/** Avvia il loop di rendering sul canvas della vista. Restituisce la funzione di stop. */
export function startEngine(canvas: HTMLCanvasElement): () => void {
  let raf = 0;
  let running = true;
  const unsub = useEditorStore.subscribe((s, prev) => {
    if (s.doc !== prev.doc || s.transform !== prev.transform || s.textEditing !== prev.textEditing) dirty = true;
    viewDirty = true;
  });
  const loop = (t: number) => {
    if (!running) return;
    const s = getState();
    if (dirty) {
      recomposite();
      viewDirty = true;
    }
    if (s.selection && t - lastAnts > 70) {
      lastAnts = t;
      viewDirty = true;
    }
    if (viewDirty) {
      viewDirty = false;
      drawView(canvas, t);
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  const onResize = () => (viewDirty = true);
  window.addEventListener('resize', onResize);
  return () => {
    running = false;
    cancelAnimationFrame(raf);
    unsub();
    window.removeEventListener('resize', onResize);
  };
}
