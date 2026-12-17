import { useState } from 'react';
import { Circle, CircleDashed, Plus, Trash2 } from 'lucide-react';
import type { PathData } from '../../types/document';
import { worldBounds } from '../../engine/selection';
import { deletePath, fillPath, pathToSelection, strokePath } from '../../state/editActions';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { selectTool } from '../../tools/toolRegistry';
import { IconButton } from '../ui/Controls';
import { InlineRename } from '../ui/InlineRename';
import { EmptyState, PanelFooter } from './PanelChrome';

/** Pannello Tracciati: miniature vettoriali, rinomina con doppio clic, azioni nella barra in basso come in Photoshop. */

function svgPath(p: PathData): string {
  const pts = p.points;
  if (!pts.length) return '';
  let d = `M${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) d += ` C${pts[i - 1].outX} ${pts[i - 1].outY} ${pts[i].inX} ${pts[i].inY} ${pts[i].x} ${pts[i].y}`;
  if (p.closed && pts.length > 1) {
    const a = pts[pts.length - 1];
    d += ` C${a.outX} ${a.outY} ${pts[0].inX} ${pts[0].inY} ${pts[0].x} ${pts[0].y} Z`;
  }
  return d;
}

function PathThumb({ path, box }: { path: PathData; box: { x: number; y: number; w: number; h: number } }) {
  const stroke = Math.max(box.w, box.h) / 40;
  return (
    <svg className="w-[38px] h-[28px] bg-white border border-[#555] shrink-0" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <path d={svgPath(path)} fill={path.closed ? '#9e9e9e' : 'none'} stroke="#262626" strokeWidth={stroke} />
    </svg>
  );
}

function rename(id: string, name: string): void {
  const s = getState();
  s.patchDoc({ paths: s.doc.paths.map((p) => (p.id === id ? { ...p, name } : p)) });
  s.commit('Rinomina tracciato');
}

export function PathsPanel() {
  const doc = useEditorStore((s) => s.doc);
  const activeId = useEditorStore((s) => s.activePathId);
  const [renaming, setRenaming] = useState<string | null>(null);
  const box = worldBounds(doc);
  const active = doc.paths.find((p) => p.id === activeId) ?? null;
  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto" role="listbox" aria-label="Tracciati">
        {doc.paths.map((p) => (
          <div
            key={p.id}
            role="option"
            aria-selected={p.id === activeId}
            className={`flex items-center gap-2 h-[36px] px-2 border-b border-[#1f1f1f] ${p.id === activeId ? 'bg-[#4b4b4b]' : 'hover:bg-[#2f2f2f]'}`}
            onClick={() => useEditorStore.setState({ activePathId: p.id })}
            onDoubleClick={() => setRenaming(p.id)}
          >
            <PathThumb path={p} box={box} />
            {renaming === p.id ? (
              <InlineRename
                value={p.name}
                label="Nome del tracciato"
                onDone={(v) => {
                  setRenaming(null);
                  if (v && v !== p.name) rename(p.id, v);
                }}
              />
            ) : (
              <span className="flex-1 min-w-0 truncate">{p.name}</span>
            )}
            <span className="text-muted text-[11px] shrink-0">{p.points.length} punti</span>
          </div>
        ))}
        {!doc.paths.length && <EmptyState>Nessun tracciato: usa la Penna (P) per crearne uno.</EmptyState>}
      </div>
      <PanelFooter>
        <IconButton title="Riempi tracciato con il colore di primo piano" disabled={!active} onClick={() => active && fillPath(active.id)}>
          <Circle size={14} fill="currentColor" />
        </IconButton>
        <IconButton title="Traccia tracciato con il pennello" disabled={!active} onClick={() => active && strokePath(active.id)}>
          <Circle size={14} />
        </IconButton>
        <IconButton title="Carica tracciato come selezione" disabled={!active} onClick={() => active && pathToSelection(active.id)}>
          <CircleDashed size={14} />
        </IconButton>
        <IconButton
          title="Crea un nuovo tracciato con la Penna"
          onClick={() => {
            useEditorStore.setState({ activePathId: null });
            selectTool('pen');
          }}
        >
          <Plus size={15} />
        </IconButton>
        <IconButton title="Elimina tracciato" disabled={!active} onClick={() => active && deletePath(active.id)}>
          <Trash2 size={15} />
        </IconButton>
      </PanelFooter>
    </>
  );
}
