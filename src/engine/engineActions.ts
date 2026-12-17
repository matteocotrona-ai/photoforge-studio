import type { Layer } from '../types/document';
import { setMaskFromAlpha } from '../state/maskActions';
import { guardPixels } from '../state/layerActions';
import { rasterizeLayer } from '../state/mergeActions';
import { getState, useEditorStore } from '../state/useEditorStore';
import { removeBackground } from './backgroundRemoval';
import { createCanvas, ctx2d } from './canvasUtils';
import { requestRender } from './canvasEngine';
import { contentAwareFill } from './contentAwareFill';
import { maskToCanvas } from './floodFill';
import { selectionMaskArray } from './selection';

/** Azioni dei motori avanzati invocate da menu e pannelli. */

let running = false;

/**
 * Il livello esiste ancora con lo stesso buffer (e, se indicata, la stessa versione)?
 * Annulla/elimina sostituiscono il buffer; un'altra modifica ne cambia la versione.
 */
export function unchangedLayer(id: string, canvas: HTMLCanvasElement, version?: number): Layer | null {
  const current = getState().doc.layers.find((l) => l.id === id);
  if (current && current.canvas === canvas && (version === undefined || current.version === version)) return current;
  getState().toast('warning', 'Il livello è stato modificato durante l’elaborazione: risultato scartato. Riprova.');
  return null;
}

/** Rimozione sfondo sul livello attivo: produce una maschera di livello pulita (non distruttiva). */
export async function runBackgroundRemoval(): Promise<void> {
  const s = getState();
  if (running) {
    s.toast('info', 'Un’elaborazione è già in corso: attendi che termini e riprova.');
    return;
  }
  const layer = s.activeLayer();
  if (!layer) {
    s.toast('warning', 'Seleziona un livello per rimuovere lo sfondo.');
    return;
  }
  if (layer.locked) {
    s.toast('warning', 'Livello bloccato: sbloccalo per rimuovere lo sfondo.', { label: 'Sblocca', run: () => getState().updateLayer(layer.id, { locked: false }) });
    return;
  }
  if (layer.type === 'text' || layer.type === 'shape') {
    s.toast('warning', 'La rimozione sfondo richiede un livello raster o Smart Object.', { label: 'Rasterizza', run: () => rasterizeLayer(layer.id) });
    return;
  }
  running = true;
  const useAI = s.settings.removeBgUseAI;
  s.setBusy(useAI ? 'Caricamento modello di rimozione sfondo…' : 'Rimozione sfondo (motore locale)…');
  try {
    const res = await removeBackground(layer.canvas, useAI, (msg) => getState().setBusy(msg));
    if (res.fallbackReason) {
      getState().toast('warning', `Modello AI non disponibile (${res.fallbackReason}): usato il motore locale di segmentazione.`);
    }
    const current = unchangedLayer(layer.id, layer.canvas);
    if (!current) return;
    const alpha = maskToCanvas(res.mask, layer.canvas.width, layer.canvas.height);
    if (current.mask && current.maskEnabled) {
      const ctx = ctx2d(alpha);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(current.mask, 0, 0);
    }
    setMaskFromAlpha(layer.id, alpha, 'Rimuovi sfondo');
    getState().toast('success', `Sfondo rimosso (${res.engine === 'ai' ? 'modello AI' : 'segmentazione locale'}). Maschera di livello creata.`);
  } catch (e) {
    getState().toast('error', `Rimozione sfondo non riuscita: ${e instanceof Error ? e.message : String(e)}. Riprova, oppure disattiva il modello AI dal menu Filtro.`);
  } finally {
    running = false;
    getState().setBusy(null);
  }
}

/** Content-Aware Fill sull'area selezionata o, in assenza di selezione, sulle aree nascoste dalla maschera. */
export async function runContentAwareFill(): Promise<void> {
  const s = getState();
  if (running) {
    s.toast('info', 'Un’elaborazione è già in corso: attendi che termini e riprova.');
    return;
  }
  const layer = guardPixels();
  if (!layer) return;
  const w = layer.canvas.width;
  const h = layer.canvas.height;
  let weights: Uint8Array;
  let fromMask = false;
  if (s.selection) {
    weights = selectionMaskArray(s.selection, layer);
  } else if (layer.mask && layer.maskEnabled) {
    fromMask = true;
    const md = ctx2d(layer.mask).getImageData(0, 0, w, h).data;
    weights = new Uint8Array(w * h);
    for (let i = 0; i < weights.length; i++) weights[i] = 255 - md[i * 4 + 3];
  } else {
    s.toast('warning', 'Crea una selezione (o una maschera) dell’area da ricostruire.');
    return;
  }
  // il buco viene leggermente dilatato per includere gli aloni del bordo
  const hole = new Uint8Array(w * h);
  let count = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let dy = -2; dy <= 2 && !v; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && weights[ny * w + nx] > 20) {
            v = 1;
            break;
          }
        }
      hole[y * w + x] = v;
      count += v;
    }
  if (!count || count === w * h) {
    s.toast('warning', count ? 'L’area da riempire copre tutto il livello: nessun contenuto da campionare.' : 'L’area selezionata non interseca il livello.');
    return;
  }
  running = true;
  s.setBusy('Riempimento in base al contenuto… 0%');
  try {
    const ctx = ctx2d(layer.canvas);
    const img = ctx.getImageData(0, 0, w, h);
    const res = await contentAwareFill(img, hole, {
      onProgress: (p) => getState().setBusy(`Riempimento in base al contenuto… ${Math.round(p * 100)}%`),
    });
    if (!unchangedLayer(layer.id, layer.canvas)) return;
    const out = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const k = fromMask ? (hole[i] ? 1 : 0) : Math.min(1, (weights[i] / 255) * 1.0 + (hole[i] && weights[i] < 255 ? 0.35 : 0));
      for (let c = 0; c < 4; c++) out.data[i * 4 + c] = img.data[i * 4 + c] + (res.data[i * 4 + c] - img.data[i * 4 + c]) * k;
    }
    ctx.putImageData(out, 0, 0);
    if (fromMask) {
      const full = createCanvas(w, h);
      const fctx = ctx2d(full);
      fctx.fillStyle = '#fff';
      fctx.fillRect(0, 0, w, h);
      useEditorStore.getState().updateLayer(layer.id, { mask: full });
    }
    getState().touchLayer(layer.id);
    requestRender(layer.id);
    getState().commit('Riempimento in base al contenuto');
    getState().toast('success', 'Area ricostruita con Riempimento in base al contenuto.');
  } catch (e) {
    getState().toast('error', `Riempimento in base al contenuto non riuscito: ${e instanceof Error ? e.message : String(e)}. Riprova con una selezione più piccola.`);
  } finally {
    running = false;
    getState().setBusy(null);
  }
}
