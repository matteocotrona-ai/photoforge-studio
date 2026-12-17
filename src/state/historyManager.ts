import type { EditorDocument, Layer, Selection } from '../types/document';
import type { DocSnapshot, HistoryEntry } from '../types/tools';
import { cloneCanvas, uid } from '../engine/canvasUtils';

/**
 * Cronologia Undo/Redo (max 30 stati). Gli snapshot condividono i buffer canvas
 * per (id livello, versione): un livello non modificato non viene mai ricopiato.
 */

export const MAX_HISTORY = 30;

const canvasStore = new Map<string, HTMLCanvasElement>();
/** cronologie "sospese" (es. documento padre durante la modifica di uno Smart Object) */
let pinned: HistoryEntry[][] = [];

export function setPinnedHistories(lists: HistoryEntry[][]): void {
  pinned = lists;
}

function keyFor(layer: Layer): string {
  return `${layer.id}:${layer.version}`;
}

export function snapshotDocument(doc: EditorDocument, selection: Selection | null, activeLayerId: string | null): DocSnapshot {
  const layers = doc.layers.map((l) => {
    const canvasKey = keyFor(l);
    if (!canvasStore.has(canvasKey)) canvasStore.set(canvasKey, cloneCanvas(l.canvas));
    let maskKey: string | null = null;
    if (l.mask) {
      maskKey = `${canvasKey}:mask`;
      if (!canvasStore.has(maskKey)) canvasStore.set(maskKey, cloneCanvas(l.mask));
    }
    const meta: Record<string, unknown> = { ...l, canvas: undefined, mask: undefined };
    meta.filters = { ...l.filters };
    if (l.text) meta.text = { ...l.text };
    if (l.shape) meta.shape = { ...l.shape };
    if (l.smart) meta.smart = { ...l.smart };
    if (l.frame) meta.frame = { ...l.frame };
    return { meta, canvasKey, maskKey };
  });
  return {
    layers,
    groups: doc.groups.map((g) => ({ ...g })),
    artboards: doc.artboards.map((a) => ({ ...a })),
    paths: doc.paths.map((p) => ({ ...p, points: p.points.map((pt) => ({ ...pt })) })),
    slices: doc.slices.map((s) => ({ ...s })),
    width: doc.width,
    height: doc.height,
    colorProfile: doc.colorProfile,
    softProof: doc.softProof,
    selection,
    activeLayerId,
  };
}

/** Ricostruisce lo stato documento da uno snapshot (i canvas vengono clonati). */
export function restoreSnapshot(
  base: EditorDocument,
  snap: DocSnapshot,
): { doc: EditorDocument; selection: Selection | null; activeLayerId: string | null } {
  const layers: Layer[] = snap.layers.map((ls) => {
    const src = canvasStore.get(ls.canvasKey);
    const maskSrc = ls.maskKey ? canvasStore.get(ls.maskKey) : null;
    const meta = ls.meta as unknown as Layer;
    return {
      ...meta,
      filters: { ...meta.filters },
      text: meta.text ? { ...meta.text } : undefined,
      shape: meta.shape ? { ...meta.shape } : undefined,
      smart: meta.smart ? { ...meta.smart } : undefined,
      frame: meta.frame ? { ...meta.frame } : undefined,
      canvas: src ? cloneCanvas(src) : document.createElement('canvas'),
      mask: maskSrc ? cloneCanvas(maskSrc) : null,
    };
  });
  const doc: EditorDocument = {
    ...base,
    width: snap.width,
    height: snap.height,
    colorProfile: snap.colorProfile as EditorDocument['colorProfile'],
    softProof: snap.softProof,
    layers,
    groups: (snap.groups as EditorDocument['groups']).map((g) => ({ ...g })),
    artboards: (snap.artboards as EditorDocument['artboards']).map((a) => ({ ...a })),
    paths: (snap.paths as EditorDocument['paths']).map((p) => ({ ...p, points: p.points.map((pt) => ({ ...pt })) })),
    slices: (snap.slices as EditorDocument['slices']).map((s) => ({ ...s })),
  };
  return { doc, selection: (snap.selection as Selection | null) ?? null, activeLayerId: snap.activeLayerId };
}

/** Restituisce il canvas memorizzato di un livello in uno snapshot (per il Pennello storia). */
export function snapshotLayerCanvas(entry: HistoryEntry, layerId: string): { canvas: HTMLCanvasElement; x: number; y: number } | null {
  const ls = entry.snapshot.layers.find((l) => (l.meta as { id: string }).id === layerId);
  if (!ls) return null;
  const canvas = canvasStore.get(ls.canvasKey);
  if (!canvas) return null;
  const meta = ls.meta as { x: number; y: number };
  return { canvas, x: meta.x, y: meta.y };
}

export function makeEntry(label: string, snapshot: DocSnapshot): HistoryEntry {
  return { id: uid('h'), label, timestamp: Date.now(), snapshot };
}

/** Aggiunge una voce troncando il ramo "redo" e limitando a MAX_HISTORY. */
export function pushEntry(
  entries: HistoryEntry[],
  index: number,
  entry: HistoryEntry,
): { entries: HistoryEntry[]; index: number; dropped: number } {
  const next = entries.slice(0, index + 1);
  next.push(entry);
  let dropped = 0;
  while (next.length > MAX_HISTORY) {
    next.shift();
    dropped++;
  }
  gcCanvasStore(next);
  return { entries: next, index: next.length - 1, dropped };
}

/** Elimina i buffer non più referenziati da nessuna voce della cronologia. */
export function gcCanvasStore(entries: HistoryEntry[]): void {
  const used = new Set<string>();
  for (const e of [...entries, ...pinned.flat()]) {
    for (const l of e.snapshot.layers) {
      used.add(l.canvasKey);
      if (l.maskKey) used.add(l.maskKey);
    }
  }
  for (const k of canvasStore.keys()) if (!used.has(k)) canvasStore.delete(k);
}

export function clearHistoryStore(): void {
  canvasStore.clear();
}
