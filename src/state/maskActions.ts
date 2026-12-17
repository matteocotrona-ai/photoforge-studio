import type { Layer } from '../types/document';
import { createCanvas, ctx2d } from '../engine/canvasUtils';
import { requestRender } from '../engine/canvasEngine';
import { rasterizeLayer } from './mergeActions';
import { getState } from './useEditorStore';

/** Maschere di livello: creazione (anche da selezione), applicazione, inversione, eliminazione. */

/** Il livello è in modifica maschera e la maschera esiste davvero. */
export function editsMask(layer: Layer): boolean {
  return layer.editingMask && !!layer.mask;
}

/**
 * "Inchiostro" per disegnare sul bersaglio corrente: sui pixel il colore dato;
 * sulla maschera bianco che rivela oppure cancellazione che nasconde (in base alla luminanza).
 */
export function inkFor(layer: Layer, color: string): { color: string; gco: GlobalCompositeOperation; alpha: number } {
  if (!editsMask(layer)) return { color, gco: 'source-over', alpha: 1 };
  const n = parseInt(color.replace('#', '').slice(0, 6), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum >= 0.5 ? { color: '#ffffff', gco: 'source-over', alpha: lum } : { color: '#ffffff', gco: 'destination-out', alpha: 1 - lum };
}

/** Aggiunge una maschera di livello (dalla selezione se presente). */
export function addMask(id: string, fromSelection = true): void {
  const s = getState();
  const layer = s.doc.layers.find((l) => l.id === id);
  if (!layer) return;
  const mask = createCanvas(layer.canvas.width, layer.canvas.height);
  const ctx = ctx2d(mask);
  if (fromSelection && s.selection) {
    ctx.drawImage(s.selection.canvas, s.selection.x - layer.x, s.selection.y - layer.y);
  } else {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, mask.width, mask.height);
  }
  s.updateLayer(id, { mask, maskEnabled: true });
  requestRender(id);
  s.commit('Aggiungi maschera');
}

export function setMaskFromAlpha(id: string, alpha: HTMLCanvasElement, label: string): void {
  const s = getState();
  s.updateLayer(id, { mask: alpha, maskEnabled: true, editingMask: false });
  requestRender(id);
  s.commit(label);
}

export function deleteMask(id: string, apply = false): void {
  const s = getState();
  const layer = s.doc.layers.find((l) => l.id === id);
  if (!layer?.mask) return;
  if (apply) {
    if (layer.type !== 'raster') {
      s.toast('warning', 'Rasterizza il livello prima di applicare la maschera.', { label: 'Rasterizza', run: () => rasterizeLayer(id) });
      return;
    }
    const ctx = ctx2d(layer.canvas);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(layer.mask, 0, 0);
    ctx.restore();
  }
  s.updateLayer(id, { mask: null, editingMask: false });
  requestRender(id);
  s.commit(apply ? 'Applica maschera' : 'Elimina maschera');
}

export function invertMask(id: string): void {
  const s = getState();
  const layer = s.doc.layers.find((l) => l.id === id);
  if (!layer?.mask) return;
  const inv = createCanvas(layer.mask.width, layer.mask.height);
  const ctx = ctx2d(inv);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, inv.width, inv.height);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(layer.mask, 0, 0);
  s.updateLayer(id, { mask: inv });
  requestRender(id);
  s.commit('Inverti maschera');
}

/** Crea o rilascia la maschera di ritaglio sul livello sottostante (Ctrl+Alt+G). */
export function toggleClipping(id: string): void {
  const s = getState();
  const i = s.doc.layers.findIndex((l) => l.id === id);
  const l = s.doc.layers[i];
  if (!l) return;
  if (!l.clipped && i === 0) {
    s.toast('info', 'Non c’è un livello sotto a cui ritagliare questo livello.');
    return;
  }
  s.updateLayer(id, { clipped: !l.clipped, version: l.version });
  requestRender(id);
  s.commit(l.clipped ? 'Rilascia maschera di ritaglio' : 'Crea maschera di ritaglio');
}
