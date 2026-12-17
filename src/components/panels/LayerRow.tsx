import { memo, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, CornerLeftDown, Eye, EyeOff, Folder, FolderOpen, Frame, Lock, Shapes, Box, Type } from 'lucide-react';
import type { Layer, LayerGroup } from '../../types/document';
import { selectionFromLayer } from '../../state/editActions';
import { reorderLayer, updateGroup } from '../../state/layerActions';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { startTextEditing } from '../../tools/vectorTools';
import { editSmartContents } from '../../engine/smartObjects';
import { selectTool } from '../../tools/toolRegistry';

/** Righe del pannello Livelli: livello (miniature live, occhio, lucchetto, maschera) e gruppo. */

export const DRAG_MIME = 'application/x-photoforge-layer';

function Thumb({ canvas, version, mask }: { canvas: HTMLCanvasElement; version: number; mask?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const k = Math.min(c.width / canvas.width, c.height / canvas.height);
    const w = canvas.width * k;
    const h = canvas.height * k;
    ctx.clearRect(0, 0, c.width, c.height);
    if (mask) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, (c.width - w) / 2, (c.height - h) / 2, w, h);
  }, [canvas, version, mask]);
  return <canvas ref={ref} width={52} height={36} className={`w-[30px] h-[22px] ${mask ? '' : 'checker'} border border-[#555]`} />;
}

function Rename({ value, onDone }: { value: string; onDone: (v: string | null) => void }) {
  const [v, setV] = useState(value);
  return (
    <input
      autoFocus
      className="bg-input border border-accent rounded px-1 h-5 w-full min-w-0"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => onDone(v.trim() || null)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') onDone(v.trim() || null);
        if (e.key === 'Escape') onDone(null);
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

const TYPE_ICON = { text: Type, shape: Shapes, smart: Box, frame: Frame } as const;

export const LayerRow = memo(function LayerRow({ layer, active, indent }: { layer: Layer; active: boolean; indent: boolean }) {
  const [renaming, setRenaming] = useState(false);
  const [dropPos, setDropPos] = useState<'above' | 'below' | null>(null);
  const s = getState();
  const TypeIcon = layer.type !== 'raster' ? TYPE_ICON[layer.type] : null;
  return (
    <div
      draggable={!renaming}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_MIME, layer.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        setDropPos(e.clientY < r.top + r.height / 2 ? 'above' : 'below');
      }}
      onDragLeave={() => setDropPos(null)}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(DRAG_MIME);
        setDropPos(null);
        if (id) reorderLayer(id, layer.id, dropPos ?? 'above');
      }}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey) selectionFromLayer(layer.id);
        else s.setActiveLayer(layer.id);
      }}
      onDoubleClick={() => {
        if (layer.type === 'text') {
          selectTool('text');
          startTextEditing(layer.id, false);
        } else if (layer.type === 'smart') editSmartContents(layer.id);
      }}
      className={`relative flex items-center gap-1.5 h-[36px] pr-2 border-b border-[#2f2f2f] cursor-default ${active ? 'bg-[#3e4a57]' : 'hover:bg-[#2f2f2f]'} ${indent ? 'pl-5' : 'pl-1'}`}
    >
      {dropPos && <span className={`absolute left-0 right-0 h-[2px] bg-accent ${dropPos === 'above' ? 'top-0' : 'bottom-0'}`} />}
      <button
        className="w-6 h-full flex items-center justify-center text-muted hover:text-fg shrink-0"
        title={layer.visible ? 'Nascondi livello' : 'Mostra livello'}
        onClick={(e) => {
          e.stopPropagation();
          s.updateLayer(layer.id, { visible: !layer.visible, version: layer.version });
          getState().commit(layer.visible ? 'Nascondi livello' : 'Mostra livello');
        }}
      >
        {layer.visible ? <Eye size={14} /> : <EyeOff size={14} className="opacity-50" />}
      </button>
      {layer.clipped && <CornerLeftDown size={12} className="text-muted shrink-0" />}
      <span
        className={`relative shrink-0 ${!layer.editingMask && layer.mask ? 'outline outline-1 outline-white/70' : ''}`}
        title="Ctrl+clic: carica selezione"
        onClick={(e) => {
          if (layer.editingMask && !(e.ctrlKey || e.metaKey)) {
            e.stopPropagation();
            s.updateLayer(layer.id, { editingMask: false, version: layer.version });
            s.setActiveLayer(layer.id);
          }
        }}
      >
        <Thumb canvas={layer.canvas} version={layer.version} />
        {TypeIcon && (
          <span className="absolute -right-1 -bottom-1 bg-panel rounded-sm p-[1px]">
            <TypeIcon size={10} className="text-fg" />
          </span>
        )}
      </span>
      {layer.mask && (
        <span
          className={`shrink-0 ${layer.editingMask ? 'outline outline-1 outline-white/70' : ''} ${layer.maskEnabled ? '' : 'opacity-40'}`}
          title="Clic: modifica maschera · Shift+clic: disattiva/attiva maschera"
          onClick={(e) => {
            e.stopPropagation();
            if (e.shiftKey) {
              s.updateLayer(layer.id, { maskEnabled: !layer.maskEnabled });
              getState().commit(layer.maskEnabled ? 'Disattiva maschera' : 'Attiva maschera');
              return;
            }
            s.updateLayer(layer.id, { editingMask: true, version: layer.version });
            s.setActiveLayer(layer.id);
          }}
        >
          <Thumb canvas={layer.mask} version={layer.version} mask />
        </span>
      )}
      <span className="flex-1 min-w-0 truncate" onDoubleClick={(e) => (e.stopPropagation(), setRenaming(true))}>
        {renaming ? (
          <Rename
            value={layer.name}
            onDone={(v) => {
              setRenaming(false);
              if (v && v !== layer.name) {
                s.updateLayer(layer.id, { name: v, version: layer.version });
                getState().commit('Rinomina livello');
              }
            }}
          />
        ) : (
          <span className={layer.visible ? '' : 'text-muted'}>{layer.name}</span>
        )}
      </span>
      {layer.opacity < 1 && <span className="text-muted text-[10px]">{Math.round(layer.opacity * 100)}%</span>}
      {layer.locked && <Lock size={12} className="text-muted shrink-0" />}
    </div>
  );
});

export function GroupRow({ group, active }: { group: LayerGroup; active: boolean }) {
  const [renaming, setRenaming] = useState(false);
  const [over, setOver] = useState(false);
  const setActiveGroup = useEditorStore((s) => s.setActiveGroup);
  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const id = e.dataTransfer.getData(DRAG_MIME);
        const s = getState();
        const top = [...s.doc.layers].reverse().find((l) => l.groupId === group.id && l.id !== id);
        if (id && top) reorderLayer(id, top.id, 'above', group.id);
        else if (id) {
          s.updateLayer(id, { groupId: group.id });
          s.commit('Sposta nel gruppo');
        }
      }}
      onClick={() => setActiveGroup(group.id)}
      className={`flex items-center gap-1 h-[30px] pl-1 pr-2 border-b border-[#2f2f2f] ${active ? 'bg-[#3e4a57]' : 'hover:bg-[#2f2f2f]'} ${over ? 'ring-1 ring-accent ring-inset' : ''}`}
    >
      <button
        className="w-6 h-full flex items-center justify-center text-muted hover:text-fg"
        onClick={(e) => {
          e.stopPropagation();
          updateGroup(group.id, { visible: !group.visible }, group.visible ? 'Nascondi gruppo' : 'Mostra gruppo');
        }}
      >
        {group.visible ? <Eye size={14} /> : <EyeOff size={14} className="opacity-50" />}
      </button>
      <button
        className="text-muted hover:text-fg"
        onClick={(e) => {
          e.stopPropagation();
          updateGroup(group.id, { collapsed: !group.collapsed });
        }}
      >
        {group.collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
      </button>
      {group.collapsed ? <Folder size={14} className="text-[#d9b45a]" /> : <FolderOpen size={14} className="text-[#d9b45a]" />}
      <span className="flex-1 min-w-0 truncate ml-1" onDoubleClick={(e) => (e.stopPropagation(), setRenaming(true))}>
        {renaming ? (
          <Rename
            value={group.name}
            onDone={(v) => {
              setRenaming(false);
              if (v) updateGroup(group.id, { name: v }, 'Rinomina gruppo');
            }}
          />
        ) : (
          group.name
        )}
      </span>
      {group.opacity < 1 && <span className="text-muted text-[10px]">{Math.round(group.opacity * 100)}%</span>}
    </div>
  );
}
