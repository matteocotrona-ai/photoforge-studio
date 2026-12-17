import type { Artboard } from '../types/document';
import { rotatedBounds } from '../engine/geometry';
import { requestRender } from '../engine/canvasEngine';
import { activeArtboard } from './layerActions';
import { getState, useEditorStore } from './useEditorStore';

/** Operazioni sulle tavole da disegno e allineamento dei livelli alla tavola. */

/** Applica modifiche alla tavola senza registrare: il chiamante committa a fine modifica. */
export function patchArtboard(id: string, p: Partial<Omit<Artboard, 'id'>>): void {
  const s = getState();
  s.patchDoc({ artboards: s.doc.artboards.map((a) => (a.id === id ? { ...a, ...p } : a)) });
  requestRender();
}

/** Elimina una tavola con i suoi livelli e gruppi. Il documento conserva almeno una tavola. */
export function deleteArtboard(id: string): void {
  const s = getState();
  if (s.doc.artboards.length < 2) {
    s.toast('warning', 'Il documento deve contenere almeno una tavola da disegno.');
    return;
  }
  const ab = s.doc.artboards.find((a) => a.id === id);
  if (!ab) return;
  const groups = s.doc.groups.filter((g) => g.artboardId !== id);
  s.patchDoc({
    artboards: s.doc.artboards.filter((a) => a.id !== id),
    layers: s.doc.layers.filter((l) => l.artboardId !== id),
    groups,
  });
  const st = getState();
  st.setActiveLayer(st.doc.layers.at(-1)?.id ?? null);
  useEditorStore.setState({
    activeArtboardId: null,
    activeGroupId: groups.some((g) => g.id === s.activeGroupId) ? s.activeGroupId : null,
    selection: null,
  });
  requestRender();
  st.commit('Elimina tavola');
  st.toast('success', `${ab.name} eliminata. Ctrl+Z per ripristinarla.`);
}

export type AlignEdge = 'l' | 'ch' | 'r' | 't' | 'cv' | 'b';

/** Allinea alla tavola l'ingombro visibile del livello attivo (rotazione compresa), come in Photoshop. */
export function alignActiveLayer(where: AlignEdge): void {
  const s = getState();
  const l = s.activeLayer();
  if (!l) return;
  if (l.locked) {
    s.toast('warning', `"${l.name}" è bloccato: sbloccalo per spostarlo.`);
    return;
  }
  const ab = activeArtboard();
  const b = rotatedBounds({ x: l.x, y: l.y, w: l.canvas.width, h: l.canvas.height, rotation: l.rotation });
  let dx = 0;
  let dy = 0;
  if (where === 'l') dx = ab.x - b.x;
  if (where === 'ch') dx = ab.x + (ab.width - b.w) / 2 - b.x;
  if (where === 'r') dx = ab.x + ab.width - (b.x + b.w);
  if (where === 't') dy = ab.y - b.y;
  if (where === 'cv') dy = ab.y + (ab.height - b.h) / 2 - b.y;
  if (where === 'b') dy = ab.y + ab.height - (b.y + b.h);
  dx = Math.round(dx);
  dy = Math.round(dy);
  if (!dx && !dy) return;
  s.updateLayer(l.id, { x: l.x + dx, y: l.y + dy, version: l.version });
  requestRender(l.id);
  s.commit('Allinea livello');
}
