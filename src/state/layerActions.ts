import type { Artboard, Layer, LayerGroup } from '../types/document';
import { uid } from '../engine/canvasUtils';
import { renderLayerContent } from '../engine/layerRender';
import { requestRender } from '../engine/canvasEngine';
import { createRasterLayer, duplicateLayerData } from './docFactory';
import { rasterizeLayer } from './mergeActions';
import { getState } from './useEditorStore';

/** Azioni sui livelli: creazione, ordine, gruppi, unione, rasterizzazione, maschere, cornici. */

const TYPE_LABEL: Record<Layer['type'], string> = {
  raster: 'raster',
  text: 'di testo',
  shape: 'forma vettoriale',
  frame: 'cornice',
  smart: 'Smart Object',
};

/** Tavola attiva: quella scelta con lo strumento Tavola, altrimenti quella del livello attivo, altrimenti la prima. */
export function activeArtboard(): Artboard {
  const s = getState();
  const abs = s.doc.artboards;
  const pick = s.artboardPick && s.artboardPick.layerId === s.activeLayerId ? s.artboardPick.id : null;
  return abs.find((a) => a.id === pick) ?? abs.find((a) => a.id === s.activeLayer()?.artboardId) ?? abs[0];
}

export function artboardAt(x: number, y: number): Artboard | null {
  const abs = getState().doc.artboards;
  for (let i = abs.length - 1; i >= 0; i--) {
    const a = abs[i];
    if (x >= a.x && y >= a.y && x <= a.x + a.width && y <= a.y + a.height) return a;
  }
  return null;
}

/** Verifica che il livello attivo sia modificabile con strumenti pixel; altrimenti mostra un toast. */
export function guardPaintable(): Layer | null {
  const s = getState();
  const layer = s.activeLayer();
  if (!layer) {
    s.toast('warning', 'Nessun livello attivo: crea o seleziona un livello.', { label: 'Nuovo livello', run: () => addRasterLayer() });
    return null;
  }
  if (layer.locked) {
    s.toast('warning', `Il livello "${layer.name}" è bloccato: sbloccalo per modificarlo.`, {
      label: 'Sblocca',
      run: () => getState().updateLayer(layer.id, { locked: false }),
    });
    return null;
  }
  if (!layer.visible) {
    s.toast('warning', `Il livello "${layer.name}" è nascosto: impossibile modificarlo.`, {
      label: 'Mostra',
      run: () => getState().updateLayer(layer.id, { visible: true }),
    });
    return null;
  }
  if (layer.editingMask && layer.mask) return layer;
  if (layer.type !== 'raster') {
    s.toast('warning', `Il livello ${TYPE_LABEL[layer.type]} deve essere rasterizzato prima di essere modificato con questo strumento.`, {
      label: 'Rasterizza',
      run: () => rasterizeLayer(layer.id),
    });
    return null;
  }
  return layer;
}

/** Come guardPaintable, per strumenti che lavorano sul colore dei pixel: esclude la modifica maschera. */
export function guardPixels(): Layer | null {
  const layer = guardPaintable();
  if (!layer) return null;
  if (layer.editingMask && layer.mask) {
    getState().toast('warning', 'Questo strumento modifica i pixel: esci dalla modifica della maschera.', {
      label: 'Modifica pixel',
      run: () => getState().updateLayer(layer.id, { editingMask: false }),
    });
    return null;
  }
  if (layer.type !== 'raster') {
    getState().toast('warning', `Il livello ${TYPE_LABEL[layer.type]} deve essere rasterizzato prima di essere modificato con questo strumento.`, {
      label: 'Rasterizza',
      run: () => rasterizeLayer(layer.id),
    });
    return null;
  }
  return layer;
}

/** Verifica solo blocco/visibilità (strumenti che lavorano su qualunque tipo). */
export function guardEditable(layer: Layer | null): Layer | null {
  const s = getState();
  if (!layer) return null;
  if (layer.locked) {
    s.toast('warning', `Il livello "${layer.name}" è bloccato: sbloccalo per modificarlo.`, { label: 'Sblocca', run: () => getState().updateLayer(layer.id, { locked: false }) });
    return null;
  }
  if (!layer.visible) {
    s.toast('warning', `Il livello "${layer.name}" è nascosto: mostralo per modificarlo.`, { label: 'Mostra', run: () => getState().updateLayer(layer.id, { visible: true }) });
    return null;
  }
  return layer;
}

/** Inserisce un livello sopra il riferimento (o in cima), ereditando gruppo se presente. */
export function insertLayer(layer: Layer, aboveId: string | null = getState().activeLayerId, label?: string): void {
  const s = getState();
  const layers = [...s.doc.layers];
  const idx = aboveId ? layers.findIndex((l) => l.id === aboveId) : -1;
  if (idx >= 0) {
    const ref = layers[idx];
    if (layer.groupId === null && ref.groupId) layer.groupId = ref.groupId;
    if (layer.artboardId === null) layer.artboardId = ref.artboardId;
    layers.splice(idx + 1, 0, layer);
  } else {
    if (layer.artboardId === null) layer.artboardId = s.doc.artboards[0]?.id ?? null;
    layers.push(layer);
  }
  s.patchDoc({ layers });
  s.setActiveLayer(layer.id);
  if (label) s.commit(label);
}

export function addRasterLayer(name?: string): Layer {
  const s = getState();
  const ab = activeArtboard();
  const n = s.doc.layers.length;
  const layer = createRasterLayer(name ?? `Livello ${n}`, ab);
  insertLayer(layer, s.activeLayerId, 'Nuovo livello');
  return layer;
}

export function deleteLayer(id: string): void {
  const s = getState();
  const idx = s.doc.layers.findIndex((l) => l.id === id);
  if (idx < 0) return;
  const layers = s.doc.layers.filter((l) => l.id !== id);
  s.patchDoc({ layers });
  s.setActiveLayer(layers[Math.max(0, idx - 1)]?.id ?? null);
  s.commit('Elimina livello');
}

export function duplicateLayer(id: string): void {
  const s = getState();
  const src = s.doc.layers.find((l) => l.id === id);
  if (!src) return;
  insertLayer(duplicateLayerData(src), id, 'Duplica livello');
}

export function moveLayerBy(id: string, dir: 1 | -1): void {
  const s = getState();
  const layers = [...s.doc.layers];
  const i = layers.findIndex((l) => l.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= layers.length) return;
  const moving = layers[i];
  const neighbor = layers[j];
  if (neighbor.groupId !== moving.groupId) {
    // attraversando il confine di un gruppo il livello entra/esce dal gruppo senza cambiare posizione
    layers[i] = { ...moving, groupId: neighbor.groupId };
  } else {
    layers[i] = neighbor;
    layers[j] = moving;
  }
  s.patchDoc({ layers: normalizeGroups(layers) });
  s.commit('Riordina livelli');
}

/** Drag & drop nel pannello: sposta `dragId` sopra/sotto `targetId` o dentro un gruppo. */
export function reorderLayer(dragId: string, targetId: string, where: 'above' | 'below', intoGroup?: string | null): void {
  const s = getState();
  if (dragId === targetId) return;
  const drag = s.doc.layers.find((l) => l.id === dragId);
  const target = s.doc.layers.find((l) => l.id === targetId);
  if (!drag || !target) return;
  const rest = s.doc.layers.filter((l) => l.id !== dragId);
  const ti = rest.findIndex((l) => l.id === targetId);
  const moved: Layer = { ...drag, groupId: intoGroup !== undefined ? intoGroup : target.groupId, artboardId: target.artboardId };
  if (drag.artboardId !== target.artboardId) {
    // cambiando tavola il livello mantiene la posizione relativa all'origine della tavola
    const from = s.doc.artboards.find((a) => a.id === drag.artboardId) ?? s.doc.artboards[0];
    const to = s.doc.artboards.find((a) => a.id === target.artboardId) ?? s.doc.artboards[0];
    moved.x += to.x - from.x;
    moved.y += to.y - from.y;
  }
  rest.splice(where === 'above' ? ti + 1 : ti, 0, moved);
  s.patchDoc({ layers: normalizeGroups(rest) });
  s.commit('Sposta livello');
}

/**
 * Sposta un livello in cima a un gruppo (anche vuoto). Se il gruppo è su un'altra tavola il livello
 * la segue, mantenendo la posizione relativa all'origine della tavola.
 */
export function moveLayerIntoGroup(layerId: string, groupId: string): void {
  const s = getState();
  const group = s.doc.groups.find((g) => g.id === groupId);
  const drag = s.doc.layers.find((l) => l.id === layerId);
  if (!group || !drag) return;
  const top = [...s.doc.layers].reverse().find((l) => l.groupId === groupId && l.id !== layerId);
  if (top) {
    reorderLayer(layerId, top.id, 'above', groupId);
    return;
  }
  const from = s.doc.artboards.find((a) => a.id === drag.artboardId) ?? s.doc.artboards[0];
  const to = s.doc.artboards.find((a) => a.id === group.artboardId) ?? from;
  const moved: Layer = { ...drag, groupId, artboardId: to.id, x: drag.x + to.x - from.x, y: drag.y + to.y - from.y };
  const rest = s.doc.layers.filter((l) => l.id !== layerId);
  // gruppo vuoto: il livello va sopra l'ultimo livello della tavola di destinazione
  let at = rest.length;
  for (let i = rest.length - 1; i >= 0; i--) {
    if (rest[i].artboardId === to.id) {
      at = i + 1;
      break;
    }
  }
  rest.splice(at, 0, moved);
  s.patchDoc({ layers: normalizeGroups(rest) });
  requestRender();
  s.commit('Sposta nel gruppo');
}

/** Garantisce che i livelli di ogni gruppo siano contigui. */
export function normalizeGroups(layers: Layer[]): Layer[] {
  const out: Layer[] = [];
  const placed = new Set<string>();
  for (const l of layers) {
    if (!l.groupId) {
      out.push(l);
      continue;
    }
    if (placed.has(l.groupId)) continue;
    placed.add(l.groupId);
    for (const m of layers) if (m.groupId === l.groupId) out.push(m);
  }
  return out;
}

export function rerenderVector(id: string, patch: Partial<Layer>, label?: string): void {
  const s = getState();
  const layer = s.doc.layers.find((l) => l.id === id);
  if (!layer) return;
  const next = { ...layer, ...patch };
  const cx = layer.x + layer.canvas.width / 2;
  const cy = layer.y + layer.canvas.height / 2;
  const canvas = renderLayerContent(next);
  const keepCenter = patch.x === undefined && patch.y === undefined && layer.type !== 'text';
  s.updateLayer(id, {
    ...patch,
    canvas,
    x: keepCenter ? Math.round(cx - canvas.width / 2) : next.x,
    y: keepCenter ? Math.round(cy - canvas.height / 2) : next.y,
  });
  requestRender(id);
  if (label) s.commit(label);
}

export function createGroup(name?: string): void {
  const s = getState();
  const layer = s.activeLayer();
  const group: LayerGroup = {
    id: uid('grp'),
    name: name ?? `Gruppo ${s.doc.groups.length + 1}`,
    visible: true,
    opacity: 1,
    blendMode: 'normal',
    collapsed: false,
    artboardId: layer?.artboardId ?? s.doc.artboards[0]?.id ?? null,
  };
  const layers = s.doc.layers.map((l) => (layer && l.id === layer.id ? { ...l, groupId: group.id } : l));
  s.patchDoc({ groups: [...s.doc.groups, group], layers: normalizeGroups(layers) });
  getState().commit(layer ? 'Raggruppa livelli' : 'Nuovo gruppo');
  getState().setActiveGroup(group.id);
}

export function updateGroup(id: string, patch: Partial<LayerGroup>, label?: string): void {
  const s = getState();
  s.patchDoc({ groups: s.doc.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) });
  if (label) s.commit(label);
}

export function ungroup(id: string): void {
  const s = getState();
  s.patchDoc({
    groups: s.doc.groups.filter((g) => g.id !== id),
    layers: s.doc.layers.map((l) => (l.groupId === id ? { ...l, groupId: null } : l)),
  });
  s.commit('Separa livelli');
}

export function deleteGroup(id: string): void {
  const s = getState();
  s.patchDoc({ groups: s.doc.groups.filter((g) => g.id !== id), layers: s.doc.layers.filter((l) => l.groupId !== id) });
  s.setActiveLayer(getState().doc.layers.at(-1)?.id ?? null);
  s.commit('Elimina gruppo');
}
