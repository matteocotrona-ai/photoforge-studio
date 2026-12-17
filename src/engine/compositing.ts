import type { Artboard, EditorDocument, Layer, LayerGroup } from '../types/document';
import type { BlendMode, TransformBox } from '../types/tools';
import { createCanvas, ctx2d } from './canvasUtils';
import { applyFilters, isDefaultFilters } from './filters';
import { worldBounds } from './selection';

/** Compositing di livelli, gruppi, metodi di fusione, maschere di ritaglio e maschere di livello. */

export function blendToGCO(b: BlendMode): GlobalCompositeOperation {
  return b === 'normal' ? 'source-over' : (b as GlobalCompositeOperation);
}

export const BLEND_MODES: { id: BlendMode; label: string }[] = [
  { id: 'normal', label: 'Normale' },
  { id: 'multiply', label: 'Moltiplica' },
  { id: 'screen', label: 'Scolora' },
  { id: 'overlay', label: 'Sovrapponi' },
  { id: 'darken', label: 'Scurisci' },
  { id: 'lighten', label: 'Schiarisci' },
  { id: 'color-dodge', label: 'Colore scherma' },
  { id: 'color-burn', label: 'Colore brucia' },
  { id: 'hard-light', label: 'Luce intensa' },
  { id: 'soft-light', label: 'Luce soffusa' },
  { id: 'difference', label: 'Differenza' },
  { id: 'exclusion', label: 'Esclusione' },
  { id: 'hue', label: 'Tonalità' },
  { id: 'saturation', label: 'Saturazione' },
  { id: 'color', label: 'Colore' },
  { id: 'luminosity', label: 'Luminosità' },
];

export interface CompositeOptions {
  transform?: TransformBox | null;
  /** esclude livelli (es. durante l'editing testo inline) */
  hidden?: Set<string>;
}

const renderCache = new Map<string, { key: string; canvas: HTMLCanvasElement }>();

/** Canvas del livello con filtri non distruttivi e maschera già applicati (con cache). */
export function getRenderCanvas(layer: Layer): HTMLCanvasElement {
  const hasFilters = !isDefaultFilters(layer.filters);
  const hasMask = !!layer.mask && layer.maskEnabled;
  if (!hasFilters && !hasMask) return layer.canvas;
  const key = `${layer.version}|${hasMask ? 1 : 0}|${hasFilters ? JSON.stringify(layer.filters) : ''}|${layer.canvas.width}x${layer.canvas.height}`;
  const cached = renderCache.get(layer.id);
  if (cached && cached.key === key) return cached.canvas;
  let out = hasFilters ? applyFilters(layer.canvas, layer.filters) : createCanvas(layer.canvas.width, layer.canvas.height);
  if (!hasFilters) ctx2d(out).drawImage(layer.canvas, 0, 0);
  if (hasMask && layer.mask) {
    const ctx = ctx2d(out);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(layer.mask, 0, 0);
    ctx.restore();
  }
  renderCache.set(layer.id, { key, canvas: out });
  return out;
}

export function pruneRenderCache(ids: Set<string>): void {
  for (const k of renderCache.keys()) if (!ids.has(k)) renderCache.delete(k);
}

/** Matrice affine che porta il box originale nel box corrente della trasformazione libera. */
export function transformMatrix(t: TransformBox): DOMMatrix {
  const o = t.orig;
  const c = t.cur;
  const sx = o.w ? c.w / o.w : 1;
  const sy = o.h ? c.h / o.h : 1;
  return new DOMMatrix()
    .translate(c.x + c.w / 2, c.y + c.h / 2)
    .rotate((c.rotation * 180) / Math.PI)
    .scale(sx, sy)
    .rotate((-o.rotation * 180) / Math.PI)
    .translate(-(o.x + o.w / 2), -(o.y + o.h / 2));
}

/** Disegna un livello in un contesto già impostato in coordinate mondo. */
export function drawLayer(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  opts: CompositeOptions,
  opacity = layer.opacity,
  blend: BlendMode = layer.blendMode,
): void {
  const src = getRenderCanvas(layer);
  const w = layer.canvas.width;
  const h = layer.canvas.height;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.globalCompositeOperation = blendToGCO(blend);
  if (opts.transform && opts.transform.layerIds.includes(layer.id)) {
    const m = transformMatrix(opts.transform);
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.imageSmoothingQuality = 'high';
  }
  ctx.translate(layer.x + w / 2, layer.y + h / 2);
  if (layer.rotation) ctx.rotate(layer.rotation);
  ctx.drawImage(src, -w / 2, -h / 2);
  ctx.restore();
}

function tempLike(ctx: CanvasRenderingContext2D, ox: number, oy: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = createCanvas(ctx.canvas.width, ctx.canvas.height);
  const t = ctx2d(c);
  t.translate(-ox, -oy);
  return [c, t];
}

/** Rende una sequenza di livelli gestendo le maschere di ritaglio (clipping). */
function renderLayerList(ctx: CanvasRenderingContext2D, layers: Layer[], opts: CompositeOptions, ox: number, oy: number): void {
  let i = 0;
  while (i < layers.length) {
    const base = layers[i];
    let j = i + 1;
    const clips: Layer[] = [];
    while (j < layers.length && layers[j].clipped && layers[j].groupId === base.groupId) {
      clips.push(layers[j]);
      j++;
    }
    const isHidden = !base.visible || opts.hidden?.has(base.id);
    if (!isHidden) {
      const visibleClips = clips.filter((c) => c.visible && !opts.hidden?.has(c.id));
      if (!visibleClips.length) {
        drawLayer(ctx, base, opts);
      } else {
        const [baseC, bctx] = tempLike(ctx, ox, oy);
        drawLayer(bctx, base, opts, 1, 'normal');
        for (const clip of visibleClips) {
          const [clipC, cctx] = tempLike(ctx, ox, oy);
          drawLayer(cctx, clip, opts, clip.opacity, 'normal');
          cctx.setTransform(1, 0, 0, 1, 0, 0);
          cctx.globalCompositeOperation = 'destination-in';
          cctx.drawImage(baseC, 0, 0);
          bctx.save();
          bctx.setTransform(1, 0, 0, 1, 0, 0);
          bctx.globalCompositeOperation = blendToGCO(clip.blendMode) === 'source-over' ? 'source-atop' : blendToGCO(clip.blendMode);
          bctx.drawImage(clipC, 0, 0);
          bctx.restore();
        }
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = base.opacity;
        ctx.globalCompositeOperation = blendToGCO(base.blendMode);
        ctx.drawImage(baseC, 0, 0);
        ctx.restore();
      }
    }
    i = j;
  }
}

/** Rende tutti i livelli (con gruppi) di un insieme dato, in un contesto con offset (ox, oy). */
export function renderLayersInto(
  ctx: CanvasRenderingContext2D,
  layers: Layer[],
  groups: LayerGroup[],
  opts: CompositeOptions,
  ox: number,
  oy: number,
): void {
  ctx.save();
  ctx.translate(-ox, -oy);
  let i = 0;
  while (i < layers.length) {
    const gid = layers[i].groupId;
    let j = i;
    while (j < layers.length && layers[j].groupId === gid) j++;
    const chunk = layers.slice(i, j);
    if (!gid) {
      renderLayerList(ctx, chunk, opts, ox, oy);
    } else {
      const group = groups.find((g) => g.id === gid);
      if (!group || group.visible) {
        const [gc, gctx] = tempLike(ctx, ox, oy);
        renderLayerList(gctx, chunk, opts, ox, oy);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = group?.opacity ?? 1;
        ctx.globalCompositeOperation = blendToGCO(group?.blendMode ?? 'normal');
        ctx.drawImage(gc, 0, 0);
        ctx.restore();
      }
    }
    i = j;
  }
  ctx.restore();
}

/** Composita una singola tavola da disegno (dimensioni tavola). */
export function compositeArtboard(doc: EditorDocument, ab: Artboard, opts: CompositeOptions = {}, withBackground = true): HTMLCanvasElement {
  const c = createCanvas(ab.width, ab.height);
  const ctx = ctx2d(c);
  if (withBackground && ab.background !== 'transparent') {
    ctx.fillStyle = ab.background;
    ctx.fillRect(0, 0, ab.width, ab.height);
  }
  const layers = doc.layers.filter((l) => l.artboardId === ab.id || (l.artboardId === null && doc.artboards[0]?.id === ab.id));
  renderLayersInto(ctx, layers, doc.groups, opts, ab.x, ab.y);
  return c;
}

/** Composita l'intero mondo (unione di tutte le tavole) in un canvas. */
export function compositeWorld(doc: EditorDocument, opts: CompositeOptions = {}, target?: HTMLCanvasElement): HTMLCanvasElement {
  const b = worldBounds(doc);
  const c = target && target.width === b.w && target.height === b.h ? target : createCanvas(b.w, b.h);
  const ctx = ctx2d(c);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  for (const ab of doc.artboards) {
    const abC = compositeArtboard(doc, ab, opts);
    ctx.drawImage(abC, ab.x - b.x, ab.y - b.y);
  }
  return c;
}

/** Composita il contenuto di un solo livello in coordinate mondo (per campionamento "solo livello"). */
export function layerWorldImage(doc: EditorDocument, layer: Layer): ImageData {
  const b = worldBounds(doc);
  const c = createCanvas(b.w, b.h);
  const ctx = ctx2d(c);
  ctx.translate(-b.x, -b.y);
  drawLayer(ctx, layer, {}, 1, 'normal');
  return ctx.getImageData(0, 0, b.w, b.h);
}

/** Invalida la cache di rendering di un livello (modifiche "live" durante i tratti). */
export function invalidateLayerCache(id: string): void {
  renderCache.delete(id);
}
