import type { Layer } from '../types/document';
import { createDocument } from '../state/docFactory';
import { setPinnedHistories } from '../state/historyManager';
import { getState, useEditorStore } from '../state/useEditorStore';
import { cloneCanvas, contentBounds, createCanvas, ctx2d } from './canvasUtils';
import { requestRender } from './canvasEngine';
import { compositeArtboard } from './compositing';
import { renderSmartCanvas } from './layerRender';
import { reanchorMask } from './maskUtils';

/**
 * Smart Object: il livello conserva un buffer sorgente immutabile ad alta risoluzione.
 * Le trasformazioni modificano solo w/h/rotazione e il canvas viene sempre rigenerato dalla sorgente.
 */

export function convertToSmart(id: string): void {
  const s = getState();
  const layer = s.doc.layers.find((l) => l.id === id);
  if (!layer) return;
  if (layer.type === 'smart') {
    s.toast('info', 'Il livello è già uno Smart Object.');
    return;
  }
  let source = cloneCanvas(layer.canvas);
  let x = layer.x;
  let y = layer.y;
  if (layer.type === 'raster') {
    const b = contentBounds(layer.canvas);
    if (!b) {
      s.toast('warning', 'Il livello è vuoto: impossibile convertirlo in Smart Object.');
      return;
    }
    source = createCanvas(b.w, b.h);
    ctx2d(source).drawImage(layer.canvas, -b.x, -b.y);
    x += b.x;
    y += b.y;
  }
  if (layer.mask && layer.maskEnabled) {
    const masked = cloneCanvas(source);
    const mctx = ctx2d(masked);
    mctx.globalCompositeOperation = 'destination-in';
    mctx.drawImage(layer.mask, -(x - layer.x), -(y - layer.y));
    source = masked;
  }
  const smart = { source, w: source.width, h: source.height, originalType: layer.type };
  s.updateLayer(id, {
    type: 'smart',
    smart,
    canvas: renderSmartCanvas(smart),
    x,
    y,
    mask: null,
    text: undefined,
    shape: undefined,
    frame: undefined,
    name: layer.name,
  });
  requestRender(id);
  s.commit('Converti in Smart Object');
  s.toast('success', `"${layer.name}" convertito in Smart Object (trasformazioni non distruttive).`);
}

/** Sostituisce il contenuto sorgente mantenendo dimensioni di visualizzazione e posizione. */
export function replaceSmartContent(id: string, source: HTMLCanvasElement, label = 'Sostituisci contenuto'): void {
  const s = getState();
  const layer = s.doc.layers.find((l) => l.id === id);
  if (!layer?.smart) return;
  const old = layer.smart;
  const w = Math.max(1, Math.round((old.w * source.width) / old.source.width));
  const h = Math.max(1, Math.round((old.h * source.height) / old.source.height));
  const smart = { ...old, source, w, h };
  const canvas = renderSmartCanvas(smart);
  const cx = layer.x + layer.canvas.width / 2;
  const cy = layer.y + layer.canvas.height / 2;
  const x = Math.round(cx - w / 2);
  const y = Math.round(cy - h / 2);
  const mask = layer.mask ? reanchorMask(layer.mask, layer, { x, y, w: canvas.width, h: canvas.height }) : null;
  s.updateLayer(id, { smart, canvas, x, y, mask });
  requestRender(id);
  s.commit(label);
}

/** Apre il contenuto dello Smart Object come documento temporaneo modificabile. */
export function editSmartContents(id: string): void {
  const s = getState();
  const layer = s.doc.layers.find((l) => l.id === id);
  if (!layer?.smart) {
    s.toast('warning', 'Seleziona uno Smart Object per modificarne il contenuto.');
    return;
  }
  const src = layer.smart.source;
  const sub = createDocument(`${layer.name} (Smart Object)`, src.width, src.height, s.doc.colorProfile, 'transparent');
  sub.layers[0].name = layer.name;
  sub.layers[0].canvas = cloneCanvas(src);
  const frame = { doc: s.doc, history: s.history, historyIndex: s.historyIndex, layerId: id, view: s.view };
  const stack = [...s.smartStack, frame];
  setPinnedHistories(stack.map((f) => f.history));
  useEditorStore.setState({ smartStack: stack });
  s.loadDocument(sub, 'Apri contenuto Smart Object', { keepSmartStack: true });
  s.toast('info', 'Modifica del contenuto Smart Object: usa "Salva e chiudi" per aggiornare il livello.');
}

/** Chiude la modifica del contenuto, aggiornando (o meno) lo Smart Object nel documento padre. */
export function finishSmartEdit(apply: boolean): void {
  const s = getState();
  const frame = s.smartStack[s.smartStack.length - 1];
  if (!frame) return;
  const result = apply ? compositeArtboard(s.doc, s.doc.artboards[0], {}, true) : null;
  const stack = s.smartStack.slice(0, -1);
  setPinnedHistories(stack.map((f) => f.history));
  useEditorStore.setState({
    smartStack: stack,
    doc: frame.doc,
    history: frame.history,
    historyIndex: frame.historyIndex,
    historyBrushSource: Math.min(s.historyBrushSource, frame.historyIndex),
    activeLayerId: frame.layerId,
    selection: null,
    transform: null,
    crop: null,
    view: frame.view,
  });
  requestRender();
  if (result) replaceSmartContent(frame.layerId, result, 'Aggiorna contenuto Smart Object');
}

export function isSmart(layer: Layer | null): boolean {
  return !!layer && layer.type === 'smart' && !!layer.smart;
}
