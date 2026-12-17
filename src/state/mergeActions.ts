import type { Layer } from '../types/document';
import { DEFAULT_FILTERS } from '../types/document';
import { createCanvas, ctx2d, nextVersion } from '../engine/canvasUtils';
import { requestRender } from '../engine/canvasEngine';
import { blendToGCO, compositeArtboard, drawLayer, getRenderCanvas } from '../engine/compositing';
import { bakeRotation } from '../engine/layerRender';
import { createRasterLayer } from './docFactory';
import { getState } from './useEditorStore';

/** Unione e rasterizzazione dei livelli (stesse regole di Photoshop). */

function groupHidden(l: Layer): boolean {
  const g = getState().doc.groups.find((gg) => gg.id === l.groupId);
  return !!g && !g.visible;
}

/** Pixel finali del livello (filtri e maschera attiva incorporati) nello stesso canvas locale. */
function bakedPixels(l: Layer): HTMLCanvasElement {
  const out = createCanvas(l.canvas.width, l.canvas.height);
  ctx2d(out).drawImage(getRenderCanvas(l), 0, 0);
  return out;
}

export function mergeDown(id: string): void {
  const s = getState();
  const layers = [...s.doc.layers];
  const i = layers.findIndex((l) => l.id === id);
  if (i <= 0) {
    s.toast('info', 'Non esiste un livello sottostante da unire.');
    return;
  }
  const top = layers[i];
  const below = layers[i - 1];
  for (const l of [top, below]) {
    if (!l.visible || groupHidden(l)) {
      s.toast('warning', `Il livello "${l.name}" è nascosto: mostralo per unirlo.`, {
        label: 'Mostra',
        run: () => getState().updateLayer(l.id, { visible: true }),
      });
      return;
    }
  }
  if (top.groupId !== below.groupId || top.artboardId !== below.artboardId) {
    s.toast('warning', 'Unisci sotto funziona solo tra livelli dello stesso gruppo e della stessa tavola.');
    return;
  }
  if (below.type !== 'raster') {
    s.toast('warning', 'Il livello sottostante non è raster: rasterizzalo per unire.', { label: 'Rasterizza', run: () => rasterizeLayer(below.id) });
    return;
  }
  // il livello inferiore incorpora prima maschera e filtri, poi riceve il superiore
  const merged = bakedPixels(below);
  const mctx = ctx2d(merged);
  const piece = createCanvas(merged.width, merged.height);
  const pctx = ctx2d(piece);
  pctx.translate(-below.x, -below.y);
  drawLayer(pctx, top, {}, 1, 'normal');
  if (top.clipped) {
    pctx.setTransform(1, 0, 0, 1, 0, 0);
    pctx.globalCompositeOperation = 'destination-in';
    pctx.drawImage(merged, 0, 0);
  }
  mctx.save();
  mctx.globalAlpha = top.opacity;
  mctx.globalCompositeOperation = top.clipped && top.blendMode === 'normal' ? 'source-atop' : blendToGCO(top.blendMode);
  mctx.drawImage(piece, 0, 0);
  mctx.restore();
  layers.splice(i, 1);
  layers[i - 1] = { ...below, canvas: merged, mask: null, editingMask: false, filters: { ...below.filters, ...DEFAULT_FILTERS }, version: nextVersion() };
  s.patchDoc({ layers });
  s.setActiveLayer(below.id);
  requestRender(below.id);
  s.commit('Unisci sotto');
}

/** Un livello per tavola, identico a ciò che si vede (gruppi, ritagli, metodi di fusione), su fondo bianco. */
export function flattenImage(): void {
  const s = getState();
  const layers: Layer[] = s.doc.artboards.map((ab) => {
    const flat = createRasterLayer(s.doc.artboards.length > 1 ? `Sfondo ${ab.name}` : 'Sfondo', ab);
    // come in Photoshop le aree trasparenti diventano bianche
    const c = createCanvas(ab.width, ab.height);
    const ctx = ctx2d(c);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(compositeArtboard(s.doc, ab, {}, true), 0, 0);
    flat.canvas = c;
    return flat;
  });
  s.patchDoc({ layers, groups: [] });
  s.setActiveLayer(layers[layers.length - 1]?.id ?? null);
  s.commit('Unisci immagine');
}

export function rasterizeLayer(id: string): void {
  const s = getState();
  const layer = s.doc.layers.find((l) => l.id === id);
  if (!layer) return;
  const baked = bakeRotation(layer);
  s.updateLayer(id, {
    type: 'raster',
    canvas: baked.canvas === layer.canvas ? layer.canvas : baked.canvas,
    x: baked.x,
    y: baked.y,
    rotation: 0,
    text: undefined,
    shape: undefined,
    smart: undefined,
    frame: undefined,
    mask: layer.mask && layer.rotation ? bakeRotation(layer, layer.mask).canvas : layer.mask,
  });
  requestRender(id);
  s.commit('Rasterizza livello');
  s.toast('success', `"${layer.name}" rasterizzato.`);
}

/** Rigenera il canvas dei livelli vettoriali preservando il centro. */
