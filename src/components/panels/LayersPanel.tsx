import { useMemo, useState } from 'react';
import { Contrast, Folder, Lock, LockOpen, SquarePlus, Trash2, LayoutTemplate } from 'lucide-react';
import type { BlendMode } from '../../types/tools';
import { BLEND_MODES } from '../../engine/compositing';
import { requestRender } from '../../engine/canvasEngine';
import { convertToSmart, editSmartContents } from '../../engine/smartObjects';
import { addRasterLayer, createGroup, deleteGroup, deleteLayer, duplicateLayer, reorderLayer } from '../../state/layerActions';
import { addMask, toggleClipping } from '../../state/maskActions';
import { flattenImage, mergeDown, rasterizeLayer } from '../../state/mergeActions';
import { getState, useEditorStore } from '../../state/useEditorStore';
import type { MenuItem } from '../ui/MenuBar';
import { IconButton, Label, NumberField, Select } from '../ui/Controls';
import { DRAG_MIME, GroupRow, LayerRow } from './LayerRow';
import { buildLayerTree, type LayerFilterKind } from './layerTree';
import { EmptyState, PanelFooter } from './PanelChrome';
import { openPanel } from '../../state/panels';

/** Pannello Livelli con l'anatomia di Photoshop: filtro Tipo, fusione/opacità, Blocca, elenco, barra icone. */

const FILTERS: { value: LayerFilterKind; label: string }[] = [
  { value: 'all', label: 'Tipo: tutti' },
  { value: 'raster', label: 'Tipo: pixel' },
  { value: 'text', label: 'Tipo: testo' },
  { value: 'shape', label: 'Tipo: forma' },
  { value: 'smart', label: 'Tipo: Smart Object' },
  { value: 'frame', label: 'Tipo: cornice' },
];

/** Icona Photoshop "Aggiungi maschera": rettangolo con un foro circolare. */
function MaskIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1.5" y="3" width="13" height="10" rx="1" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="8" cy="8" r="2.8" fill="currentColor" />
    </svg>
  );
}

export function layersMenu(): MenuItem[] {
  const s = getState();
  const l = s.activeLayer();
  const id = l?.id;
  return [
    { label: 'Nuovo livello', shortcut: 'Ctrl+Shift+N', action: () => void addRasterLayer() },
    { label: 'Duplica livello', shortcut: 'Ctrl+J', action: () => id && duplicateLayer(id), disabled: !id },
    { label: 'Elimina livello', action: () => id && deleteLayer(id), disabled: !id },
    { separator: true },
    { label: 'Raggruppa livelli', shortcut: 'Ctrl+G', action: () => createGroup(), disabled: !id },
    { label: 'Unisci sotto', shortcut: 'Ctrl+E', action: () => id && mergeDown(id), disabled: !id },
    { label: 'Unico livello', action: flattenImage },
    { separator: true },
    { label: 'Converti in Smart Object', action: () => id && convertToSmart(id), disabled: !l || l.type === 'smart' },
    { label: 'Modifica contenuto Smart Object', action: () => id && editSmartContents(id), disabled: l?.type !== 'smart' },
    { label: 'Rasterizza livello', action: () => id && rasterizeLayer(id), disabled: !l || l.type === 'raster' },
    { label: l?.clipped ? 'Rilascia maschera di ritaglio' : 'Crea maschera di ritaglio', shortcut: 'Ctrl+Alt+G', action: () => id && toggleClipping(id), disabled: !id },
  ];
}

function LayerControls() {
  const layer = useEditorStore((s) => s.activeLayer());
  const s = getState();
  const disabled = !layer;
  return (
    <div className="shrink-0 flex flex-col gap-1.5 px-2 py-2 border-b border-line">
      <div className="flex items-center gap-1.5">
        <Select
          title="Metodo di fusione"
          className="flex-1 min-w-0"
          value={layer?.blendMode ?? 'normal'}
          options={BLEND_MODES.map((b) => ({ value: b.id, label: b.label }))}
          onChange={(v: BlendMode) => {
            if (!layer) return;
            s.updateLayer(layer.id, { blendMode: v, version: layer.version });
            requestRender(layer.id);
            s.commit('Metodo di fusione');
          }}
        />
        <Label>Opacità:</Label>
        <NumberField
          title="Opacità del livello"
          width={44}
          suffix="%"
          min={0}
          max={100}
          value={Math.round((layer?.opacity ?? 1) * 100)}
          onChange={(v) => {
            if (!layer) return;
            s.updateLayer(layer.id, { opacity: v / 100, version: layer.version });
            requestRender(layer.id);
          }}
          onCommit={() => layer && getState().commit('Opacità livello')}
        />
      </div>
      <div className="flex items-center gap-1">
        <Label>Blocca:</Label>
        <IconButton
          title={layer?.locked ? 'Sblocca livello' : 'Blocca tutto'}
          active={!!layer?.locked}
          disabled={disabled}
          onClick={() => {
            if (!layer) return;
            s.updateLayer(layer.id, { locked: !layer.locked, version: layer.version });
            s.commit(layer.locked ? 'Sblocca livello' : 'Blocca livello');
          }}
        >
          {layer?.locked ? <Lock size={13} /> : <LockOpen size={13} />}
        </IconButton>
        {disabled && <span className="text-muted ml-1">Nessun livello selezionato</span>}
      </div>
    </div>
  );
}

function ArtboardHeader({ id, name, active }: { id: string; name: string; active: boolean }) {
  return (
    <button
      className={`w-full flex items-center gap-2 h-[28px] pl-9 pr-2 text-left border-b border-[#1f1f1f] ${active ? 'bg-[#3a3a3a]' : 'hover:bg-[#2f2f2f]'}`}
      title="Clic: rendi attiva questa tavola"
      onClick={() => useEditorStore.setState({ artboardPick: { id, layerId: getState().activeLayerId } })}
    >
      <LayoutTemplate size={13} className="text-muted shrink-0" />
      <span className="truncate font-medium">{name}</span>
    </button>
  );
}

export function LayersPanel() {
  const doc = useEditorStore((s) => s.doc);
  const activeId = useEditorStore((s) => s.activeLayerId);
  const activeGroupId = useEditorStore((s) => s.activeGroupId);
  const pick = useEditorStore((s) => s.artboardPick);
  const [filter, setFilter] = useState<LayerFilterKind>('all');
  const rows = useMemo(() => buildLayerTree(doc, filter), [doc, filter]);
  const activeLayer = doc.layers.find((l) => l.id === activeId) ?? null;
  const activeAb = pick && pick.layerId === activeId ? pick.id : activeLayer?.artboardId;
  const s = getState();
  return (
    <>
      <div className="shrink-0 px-2 pt-2">
        <Select title="Filtra i livelli per tipo" className="w-full" value={filter} options={FILTERS} onChange={setFilter} />
      </div>
      <LayerControls />
      <div
        className="flex-1 min-h-0 overflow-y-auto"
        onDragOver={(e) => e.dataTransfer.types.includes(DRAG_MIME) && e.preventDefault()}
        onDrop={(e) => {
          // rilascio nello spazio vuoto sotto l'elenco: il livello va in cima, fuori dai gruppi
          if (e.target !== e.currentTarget) return;
          const id = e.dataTransfer.getData(DRAG_MIME);
          const top = doc.layers.at(-1);
          if (id && top && top.id !== id) reorderLayer(id, top.id, 'above', null);
        }}
      >
        {rows.map((r) =>
          r.kind === 'artboard' ? (
            <ArtboardHeader key={r.artboard.id} id={r.artboard.id} name={r.artboard.name} active={r.artboard.id === activeAb} />
          ) : r.kind === 'group' ? (
            <GroupRow key={r.group.id} group={r.group} active={r.group.id === activeGroupId} depth={r.depth} />
          ) : (
            <LayerRow key={r.layer.id} layer={r.layer} active={r.layer.id === activeId && !activeGroupId} depth={r.depth} />
          ),
        )}
        {!rows.length && <EmptyState>{filter === 'all' ? 'Nessun livello: crea un livello con il pulsante + qui sotto o apri un’immagine.' : 'Nessun livello di questo tipo.'}</EmptyState>}
      </div>
      <PanelFooter>
        <IconButton title="Aggiungi maschera di livello (dalla selezione, se presente)" disabled={!activeLayer} onClick={() => activeLayer && addMask(activeLayer.id, true)}>
          <MaskIcon />
        </IconButton>
        <IconButton title="Regolazioni del livello" onClick={() => openPanel('adjust')}>
          <Contrast size={15} />
        </IconButton>
        <IconButton title="Crea un nuovo gruppo (Ctrl+G con un livello selezionato)" onClick={() => createGroup()}>
          <Folder size={15} />
        </IconButton>
        <IconButton title="Crea un nuovo livello (Ctrl+Shift+N)" onClick={() => void addRasterLayer()}>
          <SquarePlus size={15} />
        </IconButton>
        <IconButton
          title={activeGroupId ? 'Elimina gruppo' : 'Elimina livello'}
          disabled={!activeLayer && !activeGroupId}
          onClick={() => {
            if (activeGroupId) deleteGroup(activeGroupId);
            else if (activeLayer) deleteLayer(activeLayer.id);
            s.setActiveGroup(null);
          }}
        >
          <Trash2 size={15} />
        </IconButton>
      </PanelFooter>
    </>
  );
}
