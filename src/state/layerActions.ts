import type { Artboard, Layer, LayerGroup } from '../types/document';
import { ctx2d, nextVersion, uid } from '../engine/canvasUtils';
import { bakeRotation, renderLayerContent } from '../engine/layerRender';
import { requestRender } from '../engine/canvasEngine';
import { drawLayer } from '../engine/compositing';
import { createRasterLayer, duplicateLayerData } from './docFactory';
import { getState } from './useEditorStore';

/** Azioni sui livelli: creazione, ordine, gruppi, unione, rasterizzazione, maschere, cornici. */

const TYPE_LABEL: Record<Layer['type'], string> = {
  raster: 'raster',
  text: 'di testo',
  shape: 'forma vettoriale',
  frame: 'cornice',
  smart: 'Smart Object',
};

export function activeArtboard(): Artboard {
  const s = getState();
  const layer = s.activeLayer();
  return s.doc.artboards.find((a) => a.id === layer?.artboardId) ?? s.doc.artboards[0];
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
    s.toast('warning', `Il livello "${layer.name}" è bloccato.`, {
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
    s.toast('warning', `Il livello "${layer.name}" è bloccato.`, { label: 'Sblocca', run: () => getState().updateLayer(layer.id, { locked: false }) });
    return null;
  }
  if (!layer.visible) {
    s.toast('warning', `Il livello "${layer.name}" è nascosto.`, { label: 'Mostra', run: () => getState().updateLayer(layer.id, { visible: true }) });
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
  rest.splice(where === 'above' ? ti + 1 : ti, 0, moved);
  s.patchDoc({ layers: normalizeGroups(rest) });
  s.commit('Sposta livello');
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
  if (below.type !== 'raster') {
    s.toast('warning', 'Il livello sottostante non è raster: rasterizzalo per unire.', { label: 'Rasterizza', run: () => rasterizeLayer(below.id) });
    return;
  }
  const ctx = ctx2d(below.canvas);
  ctx.save();
  ctx.translate(-below.x, -below.y);
  drawLayer(ctx, top, {});
  ctx.restore();
  layers.splice(i, 1);
  layers[i - 1] = { ...below, version: nextVersion() };
  s.patchDoc({ layers });
  s.setActiveLayer(below.id);
  requestRender(below.id);
  s.commit('Unisci sotto');
}

export function flattenImage(): void {
  const s = getState();
  const layers: Layer[] = [];
  for (const ab of s.doc.artboards) {
    const flat = createRasterLayer(`Sfondo ${ab.name}`, ab);
    const ctx = ctx2d(flat.canvas);
    const own = s.doc.layers.filter((l) => l.artboardId === ab.id || (!l.artboardId && ab === s.doc.artboards[0]));
    ctx.translate(-ab.x, -ab.y);
    for (const l of own) {
      const g = s.doc.groups.find((gg) => gg.id === l.groupId);
      if (!l.visible || (g && !g.visible)) continue;
      drawLayer(ctx, l, {}, l.opacity * (g?.opacity ?? 1));
    }
    layers.push(flat);
  }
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
    mask: layer.rotation ? null : layer.mask,
  });
  requestRender(id);
  s.commit('Rasterizza livello');
  s.toast('success', `"${layer.name}" rasterizzato.`);
}

/** Rigenera il canvas dei livelli vettoriali preservando il centro. */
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
  getState().commit('Nuovo gruppo');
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
  s.commit('Separa gruppo');
}

export function deleteGroup(id: string): void {
  const s = getState();
  s.patchDoc({ groups: s.doc.groups.filter((g) => g.id !== id), layers: s.doc.layers.filter((l) => l.groupId !== id) });
  s.setActiveLayer(getState().doc.layers.at(-1)?.id ?? null);
  s.commit('Elimina gruppo');
}
