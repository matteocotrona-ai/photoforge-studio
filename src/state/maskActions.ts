import { createCanvas, ctx2d } from '../engine/canvasUtils';
import { requestRender } from '../engine/canvasEngine';
import { rasterizeLayer } from './layerActions';
import { getState } from './useEditorStore';

/** Maschere di livello: creazione (anche da selezione), applicazione, inversione, eliminazione. */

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
