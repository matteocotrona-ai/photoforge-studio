import type { Artboard, EditorDocument, Layer, LayerGroup, LayerType } from '../../types/document';

/** Righe del pannello Livelli, dall'alto in basso come in Photoshop. */

export type LayerFilterKind = 'all' | LayerType;

export type TreeRow =
  | { kind: 'artboard'; artboard: Artboard; depth: number }
  | { kind: 'group'; group: LayerGroup; depth: number }
  | { kind: 'layer'; layer: Layer; depth: number };

/**
 * Le tavole appaiono come cartelle solo se il documento ne ha più d'una (la più recente in alto).
 * I gruppi chiusi nascondono i figli; con un filtro attivo si vedono solo i livelli del tipo scelto,
 * dentro i loro gruppi (aperti, perché il filtro serve a trovarli).
 */
export function buildLayerTree(doc: EditorDocument, filter: LayerFilterKind): TreeRow[] {
  const rows: TreeRow[] = [];
  const multi = doc.artboards.length > 1;
  const matches = (l: Layer) => filter === 'all' || l.type === filter;
  const fallbackAb = doc.artboards[0]?.id ?? null;
  const abOf = (id: string | null) => id ?? fallbackAb;
  for (const ab of [...doc.artboards].reverse()) {
    const base = multi ? 1 : 0;
    const layers = doc.layers.filter((l) => abOf(l.artboardId) === ab.id);
    const section: TreeRow[] = [];
    if (filter === 'all') {
      for (const g of doc.groups) {
        if (abOf(g.artboardId) === ab.id && !doc.layers.some((l) => l.groupId === g.id)) section.push({ kind: 'group', group: g, depth: base });
      }
    }
    const seen = new Set<string>();
    for (const l of [...layers].reverse()) {
      if (!l.groupId) {
        if (matches(l)) section.push({ kind: 'layer', layer: l, depth: base });
        continue;
      }
      if (seen.has(l.groupId)) continue;
      seen.add(l.groupId);
      const g = doc.groups.find((x) => x.id === l.groupId);
      const members = layers.filter((m) => m.groupId === l.groupId && matches(m)).reverse();
      if (!g) {
        // gruppo mancante (documento importato incompleto): i livelli restano visibili al primo livello
        for (const m of members) section.push({ kind: 'layer', layer: m, depth: base });
        continue;
      }
      if (filter !== 'all' && !members.length) continue;
      section.push({ kind: 'group', group: g, depth: base });
      if (g.collapsed && filter === 'all') continue;
      for (const m of members) section.push({ kind: 'layer', layer: m, depth: base + 1 });
    }
    if (multi && (filter === 'all' || section.length)) rows.push({ kind: 'artboard', artboard: ab, depth: 0 });
    rows.push(...section);
  }
  return rows;
}
