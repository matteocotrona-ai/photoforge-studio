import { useRef } from 'react';
import { Eraser, RotateCcw, Wand2 } from 'lucide-react';
import type { LayerFilters } from '../../types/document';
import { DEFAULT_FILTERS } from '../../types/document';
import { requestRender } from '../../engine/canvasEngine';
import { FILTER_LABELS, isDefaultFilters } from '../../engine/filters';
import { runBackgroundRemoval, runContentAwareFill } from '../../engine/engineActions';
import { getState, useEditorStore } from '../../state/useEditorStore';
import { Button, IconButton, SliderRow, Toggle } from '../ui/Controls';
import { EmptyState, PanelFooter } from './PanelChrome';

/**
 * Regolazioni non distruttive del livello attivo (come il pannello Proprietà di Photoshop per le
 * regolazioni) ed elaborazioni sui pixel: rimozione sfondo e riempimento in base al contenuto.
 */

function setFilters(id: string, patch: Partial<LayerFilters> | null): void {
  const s = getState();
  const l = s.doc.layers.find((x) => x.id === id);
  if (!l) return;
  s.updateLayer(id, { filters: patch ? { ...l.filters, ...patch } : { ...DEFAULT_FILTERS }, version: l.version });
  requestRender(id);
}

function Engines() {
  const busy = useEditorStore((s) => s.busy);
  const useAI = useEditorStore((s) => s.settings.removeBgUseAI);
  const report = (e: unknown) => getState().toast('error', e instanceof Error ? e.message : String(e));
  return (
    <div className="px-3 py-2 border-t border-line flex flex-col gap-2">
      <span className="text-muted">Elaborazioni sui pixel</span>
      <div className="flex flex-wrap gap-1.5">
        <Button disabled={!!busy} onClick={() => runBackgroundRemoval().catch(report)}>
          <Eraser size={13} /> Rimuovi sfondo
        </Button>
        <Button disabled={!!busy} onClick={() => runContentAwareFill().catch(report)} title="Ricostruisce l’area selezionata con i pixel circostanti">
          <Wand2 size={13} /> Riempimento in base al contenuto
        </Button>
      </div>
      <Toggle label="Usa il modello AI per rimuovere lo sfondo" checked={useAI} onChange={(v) => getState().setSettings({ removeBgUseAI: v })} title="Se il modello non si scarica entro pochi secondi si usa il motore locale" />
      {busy && (
        <span className="text-accent" role="status">
          {busy}
        </span>
      )}
    </div>
  );
}

export function AdjustmentsPanel() {
  const layer = useEditorStore((s) => s.activeLayer());
  const dirty = useRef<string | null>(null);
  if (!layer) {
    return (
      <>
        <EmptyState>Nessun livello selezionato: scegli un livello nel pannello Livelli per regolarlo.</EmptyState>
        <Engines />
      </>
    );
  }
  const f = layer.filters;
  const commit = () => {
    if (!dirty.current) return;
    getState().commit(`Regolazione: ${dirty.current}`);
    dirty.current = null;
  };
  return (
    <>
      <div className="px-3 pt-2 pb-1 flex items-baseline gap-2">
        <span className="font-medium truncate">{layer.name}</span>
        <span className="text-muted text-[11px] shrink-0">regolazioni non distruttive</span>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-3">
        {FILTER_LABELS.map((d) => (
          <SliderRow
            key={d.key}
            label={d.label}
            min={d.min}
            max={d.max}
            step={d.step}
            value={f[d.key] as number}
            onChange={(v) => {
              dirty.current = d.label;
              setFilters(layer.id, { [d.key]: v });
            }}
            onCommit={commit}
          />
        ))}
        <div className="py-1.5">
          <Toggle
            label="Inverti"
            checked={f.invert}
            onChange={(v) => {
              setFilters(layer.id, { invert: v });
              getState().commit('Regolazione: Inverti');
            }}
          />
        </div>
      </div>
      <Engines />
      <PanelFooter info={isDefaultFilters(f) ? 'Nessuna regolazione attiva' : 'Doppio clic su un cursore: valore iniziale'}>
        <IconButton
          title="Reimposta le regolazioni del livello"
          disabled={isDefaultFilters(f)}
          onClick={() => {
            setFilters(layer.id, null);
            getState().commit('Reimposta regolazioni');
          }}
        >
          <RotateCcw size={14} />
        </IconButton>
      </PanelFooter>
    </>
  );
}
